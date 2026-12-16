// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.23;

import {Test} from "forge-std/Test.sol";
import {Semaphore} from "@semaphore-protocol/contracts/Semaphore.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {ISemaphore} from "@semaphore-protocol/contracts/interfaces/ISemaphore.sol";
import {Hashes} from "@openzeppelin/contracts/utils/cryptography/Hashes.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {EntryPoint} from "@account-abstraction/contracts/core/EntryPoint.sol";
import {IEntryPoint} from "@account-abstraction/contracts/interfaces/IEntryPoint.sol";
import {PackedUserOperation} from "@account-abstraction/contracts/interfaces/PackedUserOperation.sol";
import {SimpleAccount} from "@account-abstraction/contracts/samples/SimpleAccount.sol";
import {SimpleAccountFactory} from "@account-abstraction/contracts/samples/SimpleAccountFactory.sol";
import {VoteAnonyme} from "../src/VoteAnonyme.sol";
import {VotePaymaster} from "../src/VotePaymaster.sol";

// Le contrat de Mallory (test 9) : un compte qui accepte toutes les UserOperation et dont execute
// gaspille du gas au lieu de voter. Mallory le déploie elle-même, sans la fabrique.
contract CompteDeMallory {
    function validateUserOp(PackedUserOperation calldata, bytes32, uint256) external pure returns (uint256) {
        return 0; // toujours d'accord, aucune signature vérifiée
    }

    // Même nom et mêmes paramètres que SimpleAccount.execute : le callData passe la vérification 4.
    function execute(address, uint256, bytes calldata) external pure {
        uint256 x;
        for (uint256 i = 0; i < 10_000; i++) {
            x += i; // du gas brûlé aux frais de l'organisation
        }
    }
}

// La fabrique de Mallory (test 10) : elle crée des CompteDeMallory, à une adresse connue d'avance (CREATE2).
contract FabriqueDeMallory {
    function createAccount() external returns (address) {
        return address(new CompteDeMallory{salt: 0}());
    }
}

// Tests de VotePaymaster avec les vrais contrats ERC-4337 (EntryPoint et SimpleAccountFactory, version 0.7.0).
// Le bundler est simulé : une adresse qui appelle handleOps (étape 9).
// Les étapes et les vérifications sont numérotées comme dans docs/notions/vote-anonyme-gratuit.tex (partie 2).
contract VotePaymasterTest is Test {
    // Partie 1 : Semaphore, le vote, les inscriptions d'Alice, Bob et Carol.
    Semaphore semaphore;
    VoteAnonyme vote;
    uint256 debut;
    uint256 fin;
    string json; // test/donnees/preuves-vote.json, écrit par js/preuves-vote.mjs

    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address dave = makeAddr("dave"); // dans la liste, pas inscrit dans setUp : sert à l'inscription gratuite
    bytes32[] cheminDave; // preuve de Merkle de Dave

    // Partie 2 : ERC-4337.
    EntryPoint entryPoint;
    SimpleAccountFactory fabrique;
    VotePaymaster paymaster;
    address organisateur = makeAddr("organisateur"); // 0x9999 dans les figures
    address bundler = makeAddr("bundler"); // 0xB0B0 dans les figures
    uint256 constant COUT_MAX = 0.01 ether;
    uint256 constant DEPOT = 1 ether;

    // Limites de gas de la UserOperation (remplies par le navigateur à l'étape 8).
    uint128 constant GAS_VERIFICATION = 500_000; // création du compte + signature
    uint128 constant GAS_APPEL = 600_000; // execute -> voter -> Semaphore
    uint128 constant GAS_PAYMASTER = 100_000; // validatePaymasterUserOp
    uint256 constant GAS_AVANT_VERIFICATION = 50_000; // preVerificationGas
    uint128 constant PRIX_GAS = 1 gwei;

    function setUp() public {
        // ---------- Partie 1 : vote créé, Alice, Bob et Carol inscrits ----------
        SemaphoreVerifier verificateur = new SemaphoreVerifier();
        semaphore = new Semaphore(ISemaphoreVerifier(address(verificateur)));

        debut = block.timestamp + 1 days;
        fin = debut + 1 days;
        string[] memory options = new string[](2);
        options[0] = "Oui";
        options[1] = "Non";

        // Arbre de Merkle des 4 adresses autorisées (mêmes formules que VoteAnonyme.t.sol).
        bytes32 fAlice = feuille(alice);
        bytes32 fBob = feuille(bob);
        bytes32 fCarol = feuille(carol);
        bytes32 fDave = feuille(dave);
        bytes32 noeudAB = Hashes.commutativeKeccak256(fAlice, fBob);
        bytes32 noeudCD = Hashes.commutativeKeccak256(fCarol, fDave);
        bytes32 racine = Hashes.commutativeKeccak256(noeudAB, noeudCD);

        vm.prank(organisateur);
        vote = new VoteAnonyme(
            ISemaphore(address(semaphore)), unicode"Élection du comité 2027", debut, fin, options, racine
        );

        json = vm.readFile("test/donnees/preuves-vote.json");
        uint256[] memory empreintes = vm.parseJsonUintArray(json, ".empreintes");
        bytes32[] memory chemin = new bytes32[](2);
        chemin[0] = fBob;
        chemin[1] = noeudCD;
        vm.prank(alice);
        vote.inscrire(empreintes[0], chemin);
        chemin[0] = fAlice;
        vm.prank(bob);
        vote.inscrire(empreintes[1], chemin);
        chemin[0] = fDave;
        chemin[1] = noeudAB;
        vm.prank(carol);
        vote.inscrire(empreintes[2], chemin);
        cheminDave.push(fCarol);
        cheminDave.push(noeudAB);

        // ---------- Partie 2 : contrats ERC-4337 existants ----------
        entryPoint = new EntryPoint();
        fabrique = new SimpleAccountFactory(IEntryPoint(address(entryPoint)));

        // Étape 4 : l'organisateur déploie VotePaymaster.sol (il en devient l'owner).
        vm.prank(organisateur);
        paymaster = new VotePaymaster(IEntryPoint(address(entryPoint)), address(vote), address(fabrique), COUT_MAX);

        // Étape 5 : l'organisateur dépose 1 ETH dans EntryPoint.sol au nom du paymaster.
        vm.deal(organisateur, DEPOT);
        vm.prank(organisateur);
        paymaster.deposit{value: DEPOT}();

        // Le vote s'ouvre.
        vm.warp(debut);
    }

    // ---------- Outils ----------

    // Même calcul que VoteAnonyme.feuille.
    function feuille(address votant) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(votant))));
    }

    // Lit une preuve du JSON. cle = ".aliceOui", ".bobNon", etc.
    function lirePreuve(string memory cle) internal view returns (ISemaphore.SemaphoreProof memory preuve) {
        preuve.merkleTreeDepth = vm.parseJsonUint(json, string.concat(cle, ".merkleTreeDepth"));
        preuve.merkleTreeRoot = vm.parseJsonUint(json, string.concat(cle, ".merkleTreeRoot"));
        preuve.nullifier = vm.parseJsonUint(json, string.concat(cle, ".nullifier"));
        preuve.message = vm.parseJsonUint(json, string.concat(cle, ".message"));
        preuve.scope = vm.parseJsonUint(json, string.concat(cle, ".scope"));
        uint256[] memory points = vm.parseJsonUintArray(json, string.concat(cle, ".points"));
        for (uint256 i = 0; i < 8; i++) {
            preuve.points[i] = points[i];
        }
    }

    // Étape 8 : le navigateur prépare la UserOperation d'un vote, sans la signer.
    // proprietaire = adresse de la clé privée de vote (0x7e57 dans les figures).
    function preparerUserOp(address proprietaire, ISemaphore.SemaphoreProof memory preuve)
        internal
        view
        returns (PackedUserOperation memory op)
    {
        op = preparerUserOpAppel(proprietaire, abi.encodeCall(vote.voter, (preuve)));
    }

    // Même UserOperation, pour l'inscription gratuite : execute(VoteAnonyme.sol, 0, inscrireParSignature(...)).
    function preparerInscription(address proprietaire, address votant, uint256 empreinte, bytes memory signature)
        internal
        view
        returns (PackedUserOperation memory)
    {
        return preparerUserOpAppel(
            proprietaire, abi.encodeCall(vote.inscrireParSignature, (votant, empreinte, cheminDave, signature))
        );
    }

    // Signature EIP-712 de « Inscription(empreinte) » pour ce vote (le message que le votant signe, gratuit).
    function signerInscription(uint256 cle, uint256 empreinte) internal view returns (bytes memory) {
        bytes32 domaine = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("VoteAnonyme"),
                keccak256("1"),
                block.chainid,
                address(vote)
            )
        );
        bytes32 message = keccak256(abi.encode(keccak256("Inscription(uint256 empreinte)"), empreinte));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(cle, keccak256(abi.encodePacked("\x19\x01", domaine, message)));
        return abi.encodePacked(r, s, v);
    }

    // UserOperation qui fait execute(VoteAnonyme.sol, 0, appel), depuis un compte neuf de `proprietaire`.
    function preparerUserOpAppel(address proprietaire, bytes memory appel)
        internal
        view
        returns (PackedUserOperation memory op)
    {
        // L'adresse du compte de vote est calculée avant sa création (0xC0DE dans les figures).
        op.sender = fabrique.getAddress(proprietaire, 0);
        op.nonce = 0;
        // initCode = adresse de la fabrique + appel createAccount (étape 10).
        op.initCode = abi.encodePacked(address(fabrique), abi.encodeCall(fabrique.createAccount, (proprietaire, 0)));
        // callData = execute(VoteAnonyme.sol, 0, appel), ex. voter(preuve) (étapes 13 et 14).
        op.callData = abi.encodeCall(SimpleAccount.execute, (address(vote), 0, appel));
        // Deux limites de gas rangées dans un seul nombre de 32 octets.
        op.accountGasLimits = bytes32((uint256(GAS_VERIFICATION) << 128) | GAS_APPEL);
        op.preVerificationGas = GAS_AVANT_VERIFICATION;
        // Prix maximal du gas, deux fois le même (pourboire et total) : prix fixe.
        op.gasFees = bytes32((uint256(PRIX_GAS) << 128) | PRIX_GAS);
        // paymasterAndData = adresse du paymaster + ses deux limites de gas (validation, postOp).
        op.paymasterAndData = abi.encodePacked(address(paymaster), GAS_PAYMASTER, uint128(0));
    }

    // Signe la UserOperation avec une clé privée (la clé privée de vote, ou celle de Mallory).
    function signer(PackedUserOperation memory op, uint256 cle) internal view {
        bytes32 userOpHash = entryPoint.getUserOpHash(op);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(cle, MessageHashUtils.toEthSignedMessageHash(userOpHash));
        op.signature = abi.encodePacked(r, s, v);
    }

    // Étape 9 : le bundler envoie la UserOperation dans une transaction handleOps.
    function envoyer(PackedUserOperation memory op) internal {
        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = op;
        vm.prank(bundler, bundler); // msg.sender et tx.origin = le bundler
        entryPoint.handleOps(ops, payable(bundler));
    }

    // ---------- A. Le déploiement (étapes 4 et 5) ----------

    function test_Creation_ValeursGardees() public view {
        // Étape 4 : les valeurs écrites dans le code de VotePaymaster.sol (immutable).
        assertEq(address(paymaster.entryPoint()), address(entryPoint));
        assertEq(paymaster.VOTE(), address(vote));
        assertEq(paymaster.FABRIQUE(), address(fabrique));
        assertEq(paymaster.COUT_MAX(), COUT_MAX);
        // Les dates sont lues dans VoteAnonyme.sol par le constructeur.
        assertEq(paymaster.VALIDE_APRES(), vote.DATE_DEBUT());
        assertEq(paymaster.VALIDE_JUSQUA(), vote.DATE_FIN() - 1);
        assertEq(paymaster.INSCRIPTION_JUSQUA(), vote.DATE_DEBUT() - 1);

        // Le stockage : owner = l'adresse qui a déployé (l'organisateur).
        assertEq(paymaster.owner(), organisateur);

        // Étape 5 : le dépôt est gardé par EntryPoint.sol, au nom du paymaster.
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);
        assertEq(paymaster.getDeposit(), DEPOT);
        assertEq(address(paymaster).balance, 0); // le paymaster lui-même ne garde aucun ETH
    }

    // ---------- B. Le vote qui réussit (étapes 8 à 16) ----------

    function test_Vote_ParPaymaster_Reussi() public {
        // Étape 8 : clé privée de vote créée dans le navigateur, UserOperation préparée et signée.
        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        ISemaphore.SemaphoreProof memory preuve = lirePreuve(".aliceOui");
        PackedUserOperation memory op = preparerUserOp(proprietaire, preuve);
        signer(op, cleVote);
        address compteVote = op.sender;
        assertEq(compteVote.code.length, 0); // le compte de vote n'existe pas encore

        uint256 depotAvant = entryPoint.balanceOf(address(paymaster));
        uint256 aliceAvant = alice.balance;

        // Étapes 9 à 16, dans une seule transaction du bundler.
        vm.expectEmit(address(vote));
        emit VoteAnonyme.AVote(0, preuve.nullifier);
        // Le gas de handleOps se lit avec --gas-report (ligne handleOps d'EntryPoint), pas ici.
        envoyer(op);

        // Le vote est compté (Oui 1, Non 0).
        assertEq(vote.resultats()[0], 1);
        assertEq(vote.resultats()[1], 0);

        // Étape 10 : le compte de vote existe, à l'adresse calculée d'avance, et son owner est la clé privée de vote.
        assertGt(compteVote.code.length, 0);
        assertEq(SimpleAccount(payable(compteVote)).owner(), proprietaire);

        // Étape 16 : le dépôt a payé, et le bundler a reçu exactement ce montant.
        uint256 frais = depotAvant - entryPoint.balanceOf(address(paymaster));
        emit log_named_uint("frais payes par le depot (wei)", frais);
        assertGt(frais, 0);
        assertLe(frais, COUT_MAX);
        assertEq(bundler.balance, frais);

        // Alice ne paie rien.
        assertEq(alice.balance, aliceAvant);
    }

    // ---------- C. Les triches (tableau de la section 2.4) ----------

    // Vérification 2 : Mallory prépare une UserOperation pour le compte de vote d'Alice
    // (owner = clé privée de vote d'Alice) et la signe avec SA clé.
    // SimpleAccount.sol retrouve l'adresse de Mallory, différente de owner : EntryPoint.sol refuse (AA24).
    function test_Triche_SignatureDeMallory_Refusee() public {
        (address proprietaire,) = makeAddrAndKey("cle privee de vote");
        (, uint256 cleMallory) = makeAddrAndKey("mallory");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        signer(op, cleMallory);

        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA24 signature error"));
        envoyer(op);

        // Toute la transaction est annulée : pas de compte, pas de vote, dépôt intact.
        assertEq(op.sender.code.length, 0);
        assertEq(vote.resultats()[0], 0);
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);
    }

    // Quelqu'un renvoie la même UserOperation une 2e fois (elle est publique une fois envoyée).
    // Son initCode demande de créer un compte qui existe déjà : EntryPoint.sol refuse (AA10)
    // avant même de regarder le nonce. Retirer l'initCode changerait le userOpHash, donc la signature serait fausse.
    function test_Triche_MemeUserOpDeuxFois_Refusee() public {
        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        signer(op, cleVote);
        envoyer(op);
        uint256 depotApres1erVote = entryPoint.balanceOf(address(paymaster));

        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA10 sender already constructed"));
        envoyer(op);

        // Le vote compte une seule fois et le dépôt n'a pas payé le 2e envoi.
        assertEq(vote.resultats()[0], 1);
        assertEq(entryPoint.balanceOf(address(paymaster)), depotApres1erVote);
    }

    // Vérification 8 : Mallory appelle directement execute sur le compte de vote d'Alice, sans passer
    // par EntryPoint.sol, pour lui faire appeler voter() avec une autre preuve ZK.
    // SimpleAccount.sol accepte seulement EntryPoint.sol ou son owner (la clé privée de vote).
    function test_Triche_ExecuteDirect_Refuse() public {
        // Alice a voté : son compte de vote existe.
        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        signer(op, cleVote);
        envoyer(op);
        SimpleAccount compteVote = SimpleAccount(payable(op.sender));

        bytes memory appel = abi.encodeCall(vote.voter, (lirePreuve(".bobNon")));
        vm.prank(makeAddr("mallory"));
        vm.expectRevert(bytes("account: not Owner or EntryPoint"));
        compteVote.execute(address(vote), 0, appel);

        // Seul le vote d'Alice est compté.
        assertEq(vote.resultats()[0], 1);
        assertEq(vote.resultats()[1], 0);
    }

    // Mallory essaie de retirer le dépôt de l'organisation : withdrawTo est réservée à owner (BasePaymaster).
    function test_Triche_RetraitParMallory_Refuse() public {
        address mallory = makeAddr("mallory");

        vm.prank(mallory);
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", mallory));
        paymaster.withdrawTo(payable(mallory), DEPOT);

        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);
        assertEq(mallory.balance, 0);
    }

    // Cas permis : après le vote, l'organisateur (owner) récupère ce qui reste du dépôt.
    function test_RetraitParOrganisateur_ApresLeVote() public {
        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        signer(op, cleVote);
        envoyer(op);

        vm.warp(fin); // le vote est fermé
        uint256 reste = entryPoint.balanceOf(address(paymaster));

        vm.prank(organisateur);
        paymaster.withdrawTo(payable(organisateur), reste);

        assertEq(entryPoint.balanceOf(address(paymaster)), 0);
        assertEq(organisateur.balance, reste); // l'organisateur avait déposé tout son ETH à l'étape 5
        assertEq(reste + bundler.balance, DEPOT); // 1 ETH = frais du vote d'Alice + ce qui revient à l'organisateur
    }

    // Une erreur de VotePaymaster.sol arrive enveloppée par EntryPoint.sol : FailedOpWithRevert(0, "AA33 reverted", erreur).
    function refusParPaymaster(bytes4 erreur) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(
            IEntryPoint.FailedOpWithRevert.selector, 0, "AA33 reverted", abi.encodeWithSelector(erreur)
        );
    }

    // Prépare une UserOperation correcte, remplace son callData, la signe et vérifie le refus AppelNonPaye.
    function essayerCallData(bytes memory callData) internal {
        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        op.callData = callData;
        signer(op, cleVote);

        vm.expectRevert(refusParPaymaster(VotePaymaster.AppelNonPaye.selector));
        envoyer(op);
    }

    // Vérification 4 : la UserOperation doit appeler voter() ou inscrireParSignature() de ce vote, et rien d'autre.
    // Six façons de faire payer autre chose à l'organisation, toutes refusées par VotePaymaster.sol.
    function test_Triche_AutreAppel_Refuse() public {
        address mallory = makeAddr("mallory");
        bytes memory appelVoter = abi.encodeCall(vote.voter, (lirePreuve(".aliceOui")));

        // 1. Un envoi d'ETH à Mallory.
        essayerCallData(abi.encodeCall(SimpleAccount.execute, (mallory, 1 ether, "")));

        // 2. Le bon appel à voter(), mais accompagné d'ETH.
        essayerCallData(abi.encodeCall(SimpleAccount.execute, (address(vote), 1, appelVoter)));

        // 3. Un autre contrat que VoteAnonyme.sol (ici Semaphore.sol), avec le même appel.
        essayerCallData(abi.encodeCall(SimpleAccount.execute, (address(semaphore), 0, appelVoter)));

        // 4. Le bon contrat, mais une autre fonction que voter() (ici publierAdresses).
        address[] memory paquet = new address[](1);
        paquet[0] = mallory;
        essayerCallData(
            abi.encodeCall(SimpleAccount.execute, (address(vote), 0, abi.encodeCall(vote.publierAdresses, (paquet))))
        );

        // 5. Le bon contrat, mais inscrire() : l'inscription payée par le votant n'est pas payée par l'organisation.
        bytes32[] memory chemin = new bytes32[](0);
        essayerCallData(
            abi.encodeCall(SimpleAccount.execute, (address(vote), 0, abi.encodeCall(vote.inscrire, (444, chemin))))
        );

        // 6. executeBatch, qui ferait plusieurs appels d'un coup, même si l'un d'eux est voter().
        address[] memory dest = new address[](1);
        dest[0] = address(vote);
        bytes[] memory appels = new bytes[](1);
        appels[0] = appelVoter;
        essayerCallData(abi.encodeCall(SimpleAccount.executeBatch, (dest, new uint256[](0), appels)));

        // Rien n'a été payé, aucun vote n'a été compté.
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);
        assertEq(vote.resultats()[0], 0);
    }

    // Vérification 5 : Mallory déploie elle-même son propre compte (CompteDeMallory), puis envoie une
    // UserOperation avec ce compte comme sender et un initCode vide. Son callData imite un vote,
    // donc la vérification 4 passe. VotePaymaster.sol refuse, car le compte existait avant la UserOperation.
    function test_Triche_CompteDeMallory_Refuse() public {
        CompteDeMallory compte = new CompteDeMallory();
        PackedUserOperation memory op = preparerUserOp(makeAddr("inutile"), lirePreuve(".aliceOui"));
        op.sender = address(compte);
        op.initCode = ""; // le compte existe déjà : rien à créer

        vm.expectRevert(refusParPaymaster(VotePaymaster.MauvaiseFabrique.selector));
        envoyer(op);

        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);
    }

    // Vérification 5 : Mallory utilise sa propre fabrique, qui crée un CompteDeMallory pendant la UserOperation.
    // Le compte est bien créé par cette UserOperation (initCode non vide), mais pas par SimpleAccountFactory.sol.
    function test_Triche_AutreFabrique_Refusee() public {
        FabriqueDeMallory fabriqueMallory = new FabriqueDeMallory();
        // L'adresse du compte que créera la fabrique de Mallory, calculée d'avance.
        address compte = vm.computeCreate2Address(
            bytes32(0), keccak256(type(CompteDeMallory).creationCode), address(fabriqueMallory)
        );

        PackedUserOperation memory op = preparerUserOp(makeAddr("inutile"), lirePreuve(".aliceOui"));
        op.sender = compte;
        op.initCode = abi.encodePacked(address(fabriqueMallory), abi.encodeCall(fabriqueMallory.createAccount, ()));

        vm.expectRevert(refusParPaymaster(VotePaymaster.MauvaiseFabrique.selector));
        envoyer(op);

        // Toute la transaction est annulée : le compte de Mallory n'existe pas, le dépôt est intact.
        assertEq(compte.code.length, 0);
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);
    }

    // Conséquence de la vérification 5 : le vote d'Alice échoue APRÈS la création de son compte de vote
    // (ici, une preuve ZK faite pour un autre numéro de vote). Le compte existe donc déjà.
    // Un nouvel essai depuis ce compte (initCode vide) est refusé. Avec une nouvelle clé privée de vote,
    // donc un nouveau compte de vote, et le même secret Semaphore, le vote passe.
    function test_AliceReessaie_DepuisSonCompte_Refuse() public {
        // 1er essai : le compte de vote est créé, mais voter() échoue (mauvais numéro de vote).
        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceMauvaisScope"));
        signer(op, cleVote);
        envoyer(op);
        assertGt(op.sender.code.length, 0); // le compte de vote existe
        assertEq(vote.resultats()[0], 0); // mais le vote n'est pas compté

        // 2e essai depuis le même compte : initCode vide, nonce suivant. VotePaymaster.sol refuse.
        PackedUserOperation memory op2 = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        op2.initCode = "";
        op2.nonce = 1;
        signer(op2, cleVote);
        vm.expectRevert(refusParPaymaster(VotePaymaster.MauvaiseFabrique.selector));
        envoyer(op2);

        // 3e essai : nouvelle clé privée de vote, donc nouveau compte de vote. Le vote passe.
        (address proprietaire2, uint256 cleVote2) = makeAddrAndKey("cle privee de vote 2");
        PackedUserOperation memory op3 = preparerUserOp(proprietaire2, lirePreuve(".aliceOui"));
        signer(op3, cleVote2);
        envoyer(op3);

        assertTrue(op3.sender != op.sender); // deux comptes de vote différents
        assertEq(vote.resultats()[0], 1);
    }

    // Vérification 6 : maxCost = (somme des 5 limites de gas) × prix maximal du gas, doit rester ≤ COUT_MAX.
    // Ici : 500 000 + 600 000 + 100 000 + 0 + 50 000 = 1 250 000 gas. COUT_MAX = 0,01 ETH,
    // donc le prix limite est 0,01 ETH / 1 250 000 = 8 gwei exactement.
    function test_Triche_CoutTropEleve_Refuse() public {
        uint256 gasTotal = GAS_VERIFICATION + GAS_APPEL + GAS_PAYMASTER + 0 + GAS_AVANT_VERIFICATION;
        uint128 prixLimite = uint128(COUT_MAX / gasTotal);
        assertEq(prixLimite, 8 gwei);
        assertEq(gasTotal * prixLimite, COUT_MAX); // maxCost tombe pile sur le plafond

        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");

        // 1 wei de plus sur le prix du gas : maxCost dépasse COUT_MAX (de 1 250 000 wei). Refusé.
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        op.gasFees = bytes32((uint256(prixLimite + 1) << 128) | (prixLimite + 1));
        signer(op, cleVote);
        vm.expectRevert(refusParPaymaster(VotePaymaster.CoutTropEleve.selector));
        envoyer(op);
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);

        // Prix limite exact : maxCost = COUT_MAX. Accepté, le vote est compté.
        op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        op.gasFees = bytes32((uint256(prixLimite) << 128) | prixLimite);
        signer(op, cleVote);
        envoyer(op);
        assertEq(vote.resultats()[0], 1);
        // Le dépôt a payé moins que COUT_MAX : il paie le gas réellement utilisé, pas les limites.
        assertLt(DEPOT - entryPoint.balanceOf(address(paymaster)), COUT_MAX);
    }

    // Vérification 7 : VotePaymaster.sol renvoie les dates du vote (VALIDE_APRES = DATE_DEBUT,
    // VALIDE_JUSQUA = DATE_FIN - 1). Hors de ces dates, EntryPoint.sol refuse avant l'exécution (AA32),
    // donc le dépôt ne paie rien. On teste les quatre secondes autour des deux frontières.
    function test_Triche_HorsDates_Refuse() public {
        bytes memory refusAA32 =
            abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA32 paymaster expired or not due");
        (address proprietaireA, uint256 cleA) = makeAddrAndKey("cle privee de vote d'Alice");
        (address proprietaireB, uint256 cleB) = makeAddrAndKey("cle privee de vote de Bob");
        PackedUserOperation memory opAlice = preparerUserOp(proprietaireA, lirePreuve(".aliceOui"));
        signer(opAlice, cleA);
        PackedUserOperation memory opBob = preparerUserOp(proprietaireB, lirePreuve(".bobNon"));
        signer(opBob, cleB);

        // DATE_DEBUT - 1 : une seconde trop tôt. Refusé.
        vm.warp(debut - 1);
        vm.expectRevert(refusAA32);
        envoyer(opAlice);
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);

        // DATE_DEBUT : le vote vient d'ouvrir. Accepté.
        vm.warp(debut);
        envoyer(opAlice);
        assertEq(vote.resultats()[0], 1);

        // DATE_FIN : le vote vient de fermer. Refusé, le dépôt ne bouge pas.
        vm.warp(fin);
        uint256 depot = entryPoint.balanceOf(address(paymaster));
        vm.expectRevert(refusAA32);
        envoyer(opBob);
        assertEq(entryPoint.balanceOf(address(paymaster)), depot);

        // DATE_FIN - 1 : dernière seconde du vote. Accepté.
        vm.warp(fin - 1);
        envoyer(opBob);
        assertEq(vote.resultats()[1], 1);
    }

    // ---------- D. La limite de la décision 2 : un vote refusé dans voter() est payé par le dépôt ----------

    // Alice vote, puis renvoie la même preuve ZK depuis un 2e compte de vote (nouvelle clé privée de vote).
    // VotePaymaster.sol accepte : il vérifie seulement la forme de l'appel, pas la preuve ZK ni le nullifier.
    // Pendant l'exécution, Semaphore.sol refuse (nullifier déjà utilisé) : le vote n'est pas compté,
    // mais handleOps réussit et EntryPoint.sol prend quand même les frais dans le dépôt.
    function test_Limite_DoubleVote_PayeParLeDepot() public {
        ISemaphore.SemaphoreProof memory preuve = lirePreuve(".aliceOui");

        // 1er vote d'Alice : compté.
        (address proprietaire1, uint256 cle1) = makeAddrAndKey("cle privee de vote 1");
        PackedUserOperation memory op1 = preparerUserOp(proprietaire1, preuve);
        signer(op1, cle1);
        envoyer(op1);
        assertEq(vote.resultats()[0], 1);

        // 2e vote d'Alice, même preuve, autre compte de vote.
        (address proprietaire2, uint256 cle2) = makeAddrAndKey("cle privee de vote 2");
        PackedUserOperation memory op2 = preparerUserOp(proprietaire2, preuve);
        signer(op2, cle2);
        uint256 depotAvant = entryPoint.balanceOf(address(paymaster));
        uint256 bundlerAvant = bundler.balance;

        // EntryPoint.sol publie la raison du refus dans les logs : l'erreur de Semaphore.sol.
        vm.expectEmit(address(entryPoint));
        emit IEntryPoint.UserOperationRevertReason(
            entryPoint.getUserOpHash(op2),
            op2.sender,
            0,
            abi.encodeWithSelector(ISemaphore.Semaphore__YouAreUsingTheSameNullifierTwice.selector)
        );
        envoyer(op2); // aucune erreur : la transaction du bundler réussit

        // Le vote n'est pas compté une 2e fois...
        assertEq(vote.resultats()[0], 1);
        // ... mais le dépôt a payé, et le bundler a reçu ce montant.
        uint256 frais = depotAvant - entryPoint.balanceOf(address(paymaster));
        emit log_named_uint("frais d'un double vote payes par le depot (wei)", frais);
        assertGt(frais, 0);
        assertEq(bundler.balance - bundlerAvant, frais);
    }

    // Dave n'est PAS inscrit. Il crée lui-même une clé privée de vote et envoie une preuve ZK faite avec
    // un groupe où il figure, mais qui n'est pas le groupe n° 0. VotePaymaster.sol accepte (forme correcte).
    // Semaphore.sol refuse pendant l'exécution : le vote n'est pas compté, mais le dépôt paie.
    // N'importe qui peut donc faire payer l'organisation, sans être inscrit.
    function test_Limite_NonInscrit_PayeParLeDepot() public {
        ISemaphore.SemaphoreProof memory preuve = lirePreuve(".daveNonInscrit");
        (address proprietaire, uint256 cle) = makeAddrAndKey("cle privee de vote de Dave");
        PackedUserOperation memory op = preparerUserOp(proprietaire, preuve);
        signer(op, cle);
        uint256 depotAvant = entryPoint.balanceOf(address(paymaster));

        vm.expectEmit(address(entryPoint));
        emit IEntryPoint.UserOperationRevertReason(
            entryPoint.getUserOpHash(op),
            op.sender,
            0,
            abi.encodeWithSelector(ISemaphore.Semaphore__MerkleTreeRootIsNotPartOfTheGroup.selector)
        );
        envoyer(op); // aucune erreur : la transaction du bundler réussit

        // Aucun vote compté...
        assertEq(vote.resultats()[0], 0);
        assertEq(vote.resultats()[1], 0);
        // ... mais le dépôt a payé.
        uint256 frais = depotAvant - entryPoint.balanceOf(address(paymaster));
        emit log_named_uint("frais d'un vote de non-inscrit payes par le depot (wei)", frais);
        assertGt(frais, 0);
        assertEq(bundler.balance, frais);
    }

    // ---------- E. Les vérifications d'EntryPoint.sol ajoutées à la liste ----------

    // Vérification 1 : le sender est le compte de vote d'Alice, mais l'initCode demande à la fabrique
    // de créer un compte pour une autre clé (celle de Mallory). La fabrique crée ce compte à une autre adresse.
    // EntryPoint.sol compare l'adresse créée au sender et refuse (AA14).
    function test_Triche_AdresseCreeeDifferente_Refusee() public {
        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        address mallory = makeAddr("mallory");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        op.initCode = abi.encodePacked(address(fabrique), abi.encodeCall(fabrique.createAccount, (mallory, 0)));
        signer(op, cleVote);

        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA14 initCode must return sender"));
        envoyer(op);

        // Toute la transaction est annulée : aucun des deux comptes n'existe, le dépôt est intact.
        assertEq(op.sender.code.length, 0);
        assertEq(fabrique.getAddress(mallory, 0).code.length, 0);
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);
    }

    // Vérification 3 : EntryPoint.sol réserve maxCost dans le dépôt avant d'appeler le paymaster.
    // Si le dépôt est plus petit que maxCost, il refuse (AA31). C'est ce qui arrive quand l'argent est épuisé.
    // Ici maxCost = 1 250 000 gas × 1 gwei = 0,00125 ETH.
    function test_Triche_DepotTropPetit_Refuse() public {
        uint256 maxCost =
            (GAS_VERIFICATION + GAS_APPEL + GAS_PAYMASTER + 0 + GAS_AVANT_VERIFICATION) * uint256(PRIX_GAS);
        assertEq(maxCost, 0.00125 ether);

        // L'organisateur retire presque tout : il reste 1 wei de moins que maxCost.
        vm.prank(organisateur);
        paymaster.withdrawTo(payable(organisateur), DEPOT - (maxCost - 1));
        assertEq(entryPoint.balanceOf(address(paymaster)), maxCost - 1);

        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        signer(op, cleVote);
        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA31 paymaster deposit too low"));
        envoyer(op);
        assertEq(vote.resultats()[0], 0);

        // L'organisateur ajoute 1 wei : le dépôt couvre exactement maxCost. Le vote passe.
        vm.deal(organisateur, 1);
        vm.prank(organisateur);
        paymaster.deposit{value: 1}();
        envoyer(op);
        assertEq(vote.resultats()[0], 1);
    }

    // ---------- F. Plusieurs votants ----------

    // Alice vote Oui et Bob vote Non, chacun depuis son propre compte de vote, créé avec sa propre
    // clé privée de vote. Les deux votes sont comptés, et rien ne relie un compte de vote à une adresse d'inscription.
    function test_DeuxVotants_DeuxComptes() public {
        (address proprietaireA, uint256 cleA) = makeAddrAndKey("cle privee de vote d'Alice");
        (address proprietaireB, uint256 cleB) = makeAddrAndKey("cle privee de vote de Bob");
        PackedUserOperation memory opAlice = preparerUserOp(proprietaireA, lirePreuve(".aliceOui"));
        signer(opAlice, cleA);
        PackedUserOperation memory opBob = preparerUserOp(proprietaireB, lirePreuve(".bobNon"));
        signer(opBob, cleB);

        envoyer(opAlice);
        envoyer(opBob);

        // Les deux votes sont comptés : Oui 1, Non 1.
        assertEq(vote.resultats()[0], 1);
        assertEq(vote.resultats()[1], 1);

        // Deux comptes de vote différents, et aucun n'est une adresse d'inscription.
        assertTrue(opAlice.sender != opBob.sender);
        assertTrue(opAlice.sender != alice && opAlice.sender != bob);
        assertTrue(opBob.sender != alice && opBob.sender != bob);

        // Ni Alice ni Bob n'ont payé : leurs adresses d'inscription n'ont aucun ETH en jeu.
        assertEq(alice.balance, 0);
        assertEq(bob.balance, 0);
    }

    // ---------- F. L'inscription gratuite (inscrireParSignature) ----------
    // Dave est dans la liste mais pas inscrit. Il signe le message EIP-712 (gratuit), la page envoie
    // la UserOperation depuis un compte neuf, et le paymaster paie, seulement avant le début du vote.

    function test_Inscription_ParPaymaster_Reussie() public {
        vm.warp(debut - 1 hours); // période d'inscription
        (, uint256 cleDave) = makeAddrAndKey("dave");
        (address proprietaire, uint256 cleCompte) = makeAddrAndKey("cle privee d'inscription de Dave");
        PackedUserOperation memory op = preparerInscription(proprietaire, dave, 444, signerInscription(cleDave, 444));
        signer(op, cleCompte);
        uint256 depotAvant = entryPoint.balanceOf(address(paymaster));

        vm.expectEmit(address(vote));
        emit VoteAnonyme.Inscrit(dave, 444);
        envoyer(op);

        // Dave est inscrit, son empreinte est dans le groupe.
        assertTrue(vote.aInscrit(dave));
        assertTrue(semaphore.hasMember(vote.GROUPE(), 444));
        // Le dépôt a payé, Dave n'a rien payé (il n'a jamais eu d'ETH).
        uint256 frais = depotAvant - entryPoint.balanceOf(address(paymaster));
        emit log_named_uint("frais d'une inscription payes par le depot (wei)", frais);
        assertGt(frais, 0);
        assertLe(frais, COUT_MAX);
        assertEq(dave.balance, 0);
    }

    // Dates : l'inscription est payée jusqu'à DATE_DEBUT - 1, refusée à partir de DATE_DEBUT (AA32).
    function test_Inscription_ApresDebut_Refusee() public {
        (, uint256 cleDave) = makeAddrAndKey("dave");
        (address proprietaire, uint256 cleCompte) = makeAddrAndKey("cle privee d'inscription de Dave");
        PackedUserOperation memory op = preparerInscription(proprietaire, dave, 444, signerInscription(cleDave, 444));
        signer(op, cleCompte);

        // DATE_DEBUT : le vote est ouvert, l'inscription est fermée. Refusé, le dépôt ne bouge pas.
        vm.warp(debut);
        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA32 paymaster expired or not due"));
        envoyer(op);
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);

        // DATE_DEBUT - 1 : dernière seconde de l'inscription. Accepté.
        vm.warp(debut - 1);
        envoyer(op);
        assertTrue(vote.aInscrit(dave));
    }

    // Dates : un vote envoyé pendant l'inscription reste refusé (AA32), même si l'appel voter() est accepté.
    function test_Vote_PendantInscription_Refuse() public {
        vm.warp(debut - 1 hours);
        (address proprietaire, uint256 cleVote) = makeAddrAndKey("cle privee de vote");
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        signer(op, cleVote);

        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA32 paymaster expired or not due"));
        envoyer(op);
        assertEq(entryPoint.balanceOf(address(paymaster)), DEPOT);
    }

    // Limite : une inscription avec une fausse signature (ici Mallory signe à la place de Dave) passe le paymaster
    // (il vérifie seulement la forme de l'appel), puis VoteAnonyme.sol refuse (MauvaiseSignature). Le dépôt paie.
    function test_Limite_InscriptionFausseSignature_PayeeParLeDepot() public {
        vm.warp(debut - 1 hours);
        (, uint256 cleMallory) = makeAddrAndKey("mallory");
        (address proprietaire, uint256 cleCompte) = makeAddrAndKey("cle privee de Mallory");
        PackedUserOperation memory op = preparerInscription(proprietaire, dave, 444, signerInscription(cleMallory, 444));
        signer(op, cleCompte);
        uint256 depotAvant = entryPoint.balanceOf(address(paymaster));

        vm.expectEmit(address(entryPoint));
        emit IEntryPoint.UserOperationRevertReason(
            entryPoint.getUserOpHash(op), op.sender, 0, abi.encodeWithSelector(VoteAnonyme.MauvaiseSignature.selector)
        );
        envoyer(op); // aucune erreur : la transaction du bundler réussit

        // Dave n'est pas inscrit, mais le dépôt a payé.
        assertFalse(vote.aInscrit(dave));
        uint256 frais = depotAvant - entryPoint.balanceOf(address(paymaster));
        emit log_named_uint("frais d'une inscription refusee payes par le depot (wei)", frais);
        assertGt(frais, 0);
    }

    // Anonymat : le compte qui a envoyé l'inscription (relié à l'adresse de Dave par l'événement Inscrit)
    // ne peut pas envoyer de vote payé. Il existe déjà, donc le paymaster refuse (vérification 5).
    // Le vote part forcément d'un autre compte, neuf, sans lien avec Dave.
    function test_Inscription_PuisVote_MemeCompte_Refuse() public {
        vm.warp(debut - 1 hours);
        (, uint256 cleDave) = makeAddrAndKey("dave");
        (address proprietaire, uint256 cleCompte) = makeAddrAndKey("cle privee d'inscription de Dave");
        PackedUserOperation memory inscription =
            preparerInscription(proprietaire, dave, 444, signerInscription(cleDave, 444));
        signer(inscription, cleCompte);
        envoyer(inscription);
        address compteInscription = inscription.sender;
        assertGt(compteInscription.code.length, 0);

        // Pendant le vote, une UserOperation de vote depuis ce même compte (initCode vide : il existe déjà).
        vm.warp(debut);
        PackedUserOperation memory op = preparerUserOp(proprietaire, lirePreuve(".aliceOui"));
        assertEq(op.sender, compteInscription);
        op.nonce = 1;
        op.initCode = "";
        signer(op, cleCompte);

        vm.expectRevert(refusParPaymaster(VotePaymaster.MauvaiseFabrique.selector));
        envoyer(op);
    }
}
