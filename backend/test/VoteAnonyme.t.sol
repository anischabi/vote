// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.23;

import {Test} from "forge-std/Test.sol";
import {Semaphore} from "@semaphore-protocol/contracts/Semaphore.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {ISemaphore} from "@semaphore-protocol/contracts/interfaces/ISemaphore.sol";
import {Hashes} from "@openzeppelin/contracts/utils/cryptography/Hashes.sol";
import {LeafAlreadyExists, LeafCannotBeZero} from "@zk-kit/lean-imt.sol/InternalLeanIMT.sol";
import {VoteAnonyme} from "../src/VoteAnonyme.sol";

// Tests de VoteAnonyme : création (V1-V4, V6), publication de la liste (L1, L2), inscription (I1-I5).
contract VoteAnonymeTest is Test {
    Semaphore semaphore;

    string titre = unicode"Élection du comité 2027";
    uint256 debut;
    uint256 fin;
    string[] options;

    // La liste des votants autorisés et son arbre de Merkle (calculé ici, sans JS).
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address dave = makeAddr("dave");
    address mallory = makeAddr("mallory"); // pas dans la liste
    bytes32 racine;
    bytes32[] cheminAlice;
    bytes32[] cheminBob;
    bytes32[] cheminCarol;
    // Clés privées (pour signer l'inscription gratuite). makeAddrAndKey redonne les mêmes adresses que makeAddr.
    uint256 cleAlice;
    uint256 cleBob;
    uint256 cleMallory;

    function setUp() public {
        (, cleAlice) = makeAddrAndKey("alice");
        (, cleBob) = makeAddrAndKey("bob");
        (, cleMallory) = makeAddrAndKey("mallory");

        SemaphoreVerifier verificateur = new SemaphoreVerifier();
        semaphore = new Semaphore(ISemaphoreVerifier(address(verificateur)));

        debut = block.timestamp + 1 days;
        fin = debut + 1 days;
        options.push("Oui");
        options.push("Non");

        // Arbre des 4 adresses, mêmes formules qu'OpenZeppelin :
        //              racine
        //            /        \
        //      noeudAB        noeudCD
        //      /    \         /    \
        //   fAlice  fBob   fCarol  fDave
        bytes32 fAlice = feuille(alice);
        bytes32 fBob = feuille(bob);
        bytes32 fCarol = feuille(carol);
        bytes32 fDave = feuille(dave);
        // commutativeKeccak256 : hache les deux enfants triés (pas besoin de savoir gauche/droite).
        bytes32 noeudAB = Hashes.commutativeKeccak256(fAlice, fBob);
        bytes32 noeudCD = Hashes.commutativeKeccak256(fCarol, fDave);
        racine = Hashes.commutativeKeccak256(noeudAB, noeudCD);

        // Le chemin d'un votant : son voisin, puis le nœud voisin à l'étage du dessus.
        cheminAlice.push(fBob);
        cheminAlice.push(noeudCD);
        cheminBob.push(fAlice);
        cheminBob.push(noeudCD);
        cheminCarol.push(fDave);
        cheminCarol.push(noeudAB);
    }

    // Même calcul que VoteAnonyme.feuille (format standard d'OpenZeppelin).
    function feuille(address votant) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(votant))));
    }

    function deployer() internal returns (VoteAnonyme) {
        return new VoteAnonyme(ISemaphore(address(semaphore)), titre, debut, fin, options, racine);
    }

    function test_Creation_ValeursStockees() public {
        VoteAnonyme vote = deployer();

        assertEq(address(vote.SEMAPHORE()), address(semaphore));
        assertEq(vote.ORGANISATEUR(), address(this));
        assertEq(vote.DATE_DEBUT(), debut);
        assertEq(vote.DATE_FIN(), fin);
        assertEq(vote.RACINE_ADRESSES(), racine);
        assertEq(vote.TITRE(), unicode"Élection du comité 2027");
        assertEq(vote.nbOptions(), 2);
        assertEq(vote.options(0), "Oui");
        assertEq(vote.resultats().length, 2);
        assertEq(vote.resultats()[0], 0);
    }

    // R7 : l'admin du groupe est le contrat, pas l'organisateur.
    function test_Creation_ContratAdminDuGroupe() public {
        VoteAnonyme vote = deployer();

        assertEq(semaphore.getGroupAdmin(vote.GROUPE()), address(vote));
        assertTrue(semaphore.getGroupAdmin(vote.GROUPE()) != address(this));
        assertEq(semaphore.getMerkleTreeSize(vote.GROUPE()), 0);
    }

    // Deux votes sur le même Semaphore ont deux groupes, donc deux scopes différents.
    function test_Creation_DeuxVotesDeuxGroupes() public {
        VoteAnonyme vote1 = deployer();
        VoteAnonyme vote2 = deployer();

        assertTrue(vote1.GROUPE() != vote2.GROUPE());
    }

    function test_V1_FinAvantDebut_Refuse() public {
        fin = debut;
        vm.expectRevert(VoteAnonyme.DateFinAvantDebut.selector);
        deployer();
    }

    // V2 : dateDebut == maintenant est refusé (pas de période d'inscription).
    function test_V2_DebutMaintenant_Refuse() public {
        debut = block.timestamp;
        vm.expectRevert(VoteAnonyme.DateDebutPasDansLeFutur.selector);
        deployer();
    }

    function test_V3_UneSeuleOption_Refuse() public {
        options.pop();
        vm.expectRevert(VoteAnonyme.PasAssezOptions.selector);
        deployer();
    }

    function test_V4_RacineVide_Refuse() public {
        vm.expectRevert(VoteAnonyme.RacineVide.selector);
        new VoteAnonyme(ISemaphore(address(semaphore)), titre, debut, fin, options, bytes32(0));
    }

    function test_V6_TitreVide_Refuse() public {
        titre = "";
        vm.expectRevert(VoteAnonyme.TitreVide.selector);
        deployer();
    }

    // ---------- Publication de la liste (L1, L2) ----------

    // `n` adresses différentes et réalistes : le hachage de i donne 20 octets presque tous non nuls.
    // (Des adresses comme 0x…0001 sont presque toutes à zéro, donc moins chères à envoyer.)
    function fabriquerAdresses(uint256 n) internal pure returns (address[] memory adresses) {
        adresses = new address[](n);
        for (uint256 i = 0; i < n; i++) {
            adresses[i] = address(uint160(uint256(keccak256(abi.encode(i)))));
        }
    }

    function test_Publier_EmetLaListe() public {
        VoteAnonyme vote = deployer();
        address[] memory paquet = fabriquerAdresses(3);

        // On annonce l'événement attendu, puis on fait l'appel qui doit l'émettre.
        vm.expectEmit(address(vote));
        emit VoteAnonyme.ListeVotants(paquet);
        vote.publierAdresses(paquet);
    }

    // L1 : seul l'organisateur publie.
    function test_L1_PublierParUnAutre_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(makeAddr("mallory"));
        vm.expectRevert(VoteAnonyme.PasOrganisateur.selector);
        vote.publierAdresses(fabriquerAdresses(3));
    }

    // L2 : plus de publication à partir de dateDebut.
    function test_L2_PublierApresDebut_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.warp(debut);
        vm.expectRevert(VoteAnonyme.InscriptionFermee.selector);
        vote.publierAdresses(fabriquerAdresses(3));
    }

    // Mesure : coût d'un paquet de 100 adresses (voir --gas-report).
    function test_Publier_100Adresses() public {
        VoteAnonyme vote = deployer();
        vote.publierAdresses(fabriquerAdresses(100));
    }

    // ---------- Inscription (I1 à I4) ----------
    // Les empreintes (111, 222…) sont des nombres quelconques : les vraies viendront du JS.

    function test_Inscrire_Valide() public {
        VoteAnonyme vote = deployer();

        vm.expectEmit(address(vote));
        emit VoteAnonyme.Inscrit(alice, 111);
        vm.prank(alice);
        vote.inscrire(111, cheminAlice);

        assertTrue(vote.aInscrit(alice));
        assertTrue(semaphore.hasMember(vote.GROUPE(), 111));
        assertEq(semaphore.getMerkleTreeSize(vote.GROUPE()), 1);
    }

    // Mesure : coût de chaque inscription (voir --gas-report).
    function test_Inscrire_TroisVotants() public {
        VoteAnonyme vote = deployer();

        vm.prank(alice);
        vote.inscrire(111, cheminAlice);
        vm.prank(bob);
        vote.inscrire(222, cheminBob);
        vm.prank(carol);
        vote.inscrire(333, cheminCarol);

        assertEq(semaphore.getMerkleTreeSize(vote.GROUPE()), 3);
    }

    // I1 : plus d'inscription à partir de dateDebut.
    function test_I1_InscrireApresDebut_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.warp(debut);
        vm.prank(alice);
        vm.expectRevert(VoteAnonyme.InscriptionFermee.selector);
        vote.inscrire(111, cheminAlice);
    }

    // I2 : Mallory n'est pas dans la liste ; le chemin d'Alice ne mène pas de sa feuille à la racine.
    function test_I2_HorsListe_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(mallory);
        vm.expectRevert(VoteAnonyme.PasDansLaListe.selector);
        vote.inscrire(111, cheminAlice);
    }

    // I2 : Alice est dans la liste, mais envoie le chemin de Bob.
    function test_I2_MauvaisChemin_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(alice);
        vm.expectRevert(VoteAnonyme.PasDansLaListe.selector);
        vote.inscrire(111, cheminBob);
    }

    // I3 : une adresse ne s'inscrit qu'une fois, même avec une autre empreinte.
    function test_I3_DeuxInscriptions_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(alice);
        vote.inscrire(111, cheminAlice);

        vm.prank(alice);
        vm.expectRevert(VoteAnonyme.DejaInscrit.selector);
        vote.inscrire(999, cheminAlice);
    }

    // I4 : Bob inscrit une empreinte déjà dans le groupe (celle d'Alice). Refusé par Semaphore.
    function test_I4_EmpreinteDejaDansLeGroupe_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(alice);
        vote.inscrire(111, cheminAlice);

        vm.prank(bob);
        vm.expectRevert(LeafAlreadyExists.selector);
        vote.inscrire(111, cheminBob);
    }

    // Triche « empreinte volée » : Bob voit passer l'empreinte d'Alice et l'inscrit AVANT elle.
    // Alice est refusée, mais son refus annule tout : elle n'est pas marquée inscrite,
    // et elle réussit avec une nouvelle empreinte. Bob la gêne, sans l'empêcher de voter.
    function test_EmpreinteVolee_AliceRecommence() public {
        VoteAnonyme vote = deployer();

        vm.prank(bob);
        vote.inscrire(111, cheminBob); // l'empreinte d'Alice, inscrite par Bob

        vm.prank(alice);
        vm.expectRevert(LeafAlreadyExists.selector);
        vote.inscrire(111, cheminAlice);
        assertFalse(vote.aInscrit(alice));

        vm.prank(alice);
        vote.inscrire(444, cheminAlice); // nouvelle identité, nouvelle empreinte
        assertTrue(vote.aInscrit(alice));
        assertTrue(semaphore.hasMember(vote.GROUPE(), 444));
    }

    // Une empreinte nulle est refusée par Semaphore.
    function test_EmpreinteNulle_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(alice);
        vm.expectRevert(LeafCannotBeZero.selector);
        vote.inscrire(0, cheminAlice);
    }

    // ---------- Inscription gratuite, par signature (I5) ----------
    // Le votant signe seulement le message EIP-712 ; quelqu'un d'autre (`envoyeur`) envoie la transaction.

    address envoyeur = makeAddr("envoyeur");

    // Signature EIP-712 de « Inscription(empreinte) » pour le vote `vote`, calculée ici sans le contrat.
    function signer(uint256 cle, VoteAnonyme vote, uint256 empreinte) internal view returns (bytes memory) {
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

    // Alice signe, l'envoyeur envoie : c'est Alice qui est inscrite (pas l'envoyeur).
    function test_InscrireParSignature_Valide() public {
        VoteAnonyme vote = deployer();
        bytes memory signature = signer(cleAlice, vote, 111);

        vm.expectEmit(address(vote));
        emit VoteAnonyme.Inscrit(alice, 111);
        vm.prank(envoyeur);
        vote.inscrireParSignature(alice, 111, cheminAlice, signature);

        assertTrue(vote.aInscrit(alice));
        assertFalse(vote.aInscrit(envoyeur));
        assertTrue(semaphore.hasMember(vote.GROUPE(), 111));
    }

    // Mesure : coût de chaque inscription par signature (voir --gas-report).
    function test_InscrireParSignature_TroisVotants() public {
        VoteAnonyme vote = deployer();
        (, uint256 cleCarol) = makeAddrAndKey("carol");

        vm.startPrank(envoyeur);
        vote.inscrireParSignature(alice, 111, cheminAlice, signer(cleAlice, vote, 111));
        vote.inscrireParSignature(bob, 222, cheminBob, signer(cleBob, vote, 222));
        vote.inscrireParSignature(carol, 333, cheminCarol, signer(cleCarol, vote, 333));
        vm.stopPrank();

        assertEq(semaphore.getMerkleTreeSize(vote.GROUPE()), 3);
    }

    // I5 : Bob signe, mais demande l'inscription au nom d'Alice.
    function test_I5_SignatureDeBob_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(envoyeur);
        vm.expectRevert(VoteAnonyme.MauvaiseSignature.selector);
        vote.inscrireParSignature(alice, 111, cheminAlice, signer(cleBob, vote, 111));
    }

    // I5 : la signature d'Alice est pour l'empreinte 111, l'envoyeur la remplace par 999.
    function test_I5_EmpreinteChangee_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(envoyeur);
        vm.expectRevert(VoteAnonyme.MauvaiseSignature.selector);
        vote.inscrireParSignature(alice, 999, cheminAlice, signer(cleAlice, vote, 111));
    }

    // I5 : une signature faite pour un autre vote ne sert pas ici.
    function test_I5_SignatureAutreVote_Refuse() public {
        VoteAnonyme autreVote = deployer();
        VoteAnonyme vote = deployer();

        vm.prank(envoyeur);
        vm.expectRevert(VoteAnonyme.MauvaiseSignature.selector);
        vote.inscrireParSignature(alice, 111, cheminAlice, signer(cleAlice, autreVote, 111));
    }

    // I5 : des octets qui ne sont pas une signature.
    function test_I5_SignatureIllisible_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(envoyeur);
        vm.expectRevert(VoteAnonyme.MauvaiseSignature.selector);
        vote.inscrireParSignature(alice, 111, cheminAlice, hex"1234");
    }

    // I3 : la même signature envoyée deux fois n'inscrit Alice qu'une fois.
    function test_InscrireParSignature_DeuxFois_Refuse() public {
        VoteAnonyme vote = deployer();
        bytes memory signature = signer(cleAlice, vote, 111);

        vm.startPrank(envoyeur);
        vote.inscrireParSignature(alice, 111, cheminAlice, signature);
        vm.expectRevert(VoteAnonyme.DejaInscrit.selector);
        vote.inscrireParSignature(alice, 111, cheminAlice, signature);
        vm.stopPrank();
    }

    // I2 : Mallory signe bien pour elle-même, mais n'est pas dans la liste.
    function test_InscrireParSignature_HorsListe_Refuse() public {
        VoteAnonyme vote = deployer();

        vm.prank(envoyeur);
        vm.expectRevert(VoteAnonyme.PasDansLaListe.selector);
        vote.inscrireParSignature(mallory, 111, cheminAlice, signer(cleMallory, vote, 111));
    }

    // I1 : plus d'inscription par signature à partir de dateDebut.
    function test_InscrireParSignature_ApresDebut_Refuse() public {
        VoteAnonyme vote = deployer();
        bytes memory signature = signer(cleAlice, vote, 111);

        vm.warp(debut);
        vm.prank(envoyeur);
        vm.expectRevert(VoteAnonyme.InscriptionFermee.selector);
        vote.inscrireParSignature(alice, 111, cheminAlice, signature);
    }

    // ---------- Vote (R1 à R4, R6) ----------
    // Les preuves viennent de test/donnees/preuves-vote.json, écrit par js/preuves-vote.mjs.

    string json;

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

    // Prépare un vote prêt à recevoir des preuves : déploiement, inscription d'Alice, Bob et Carol
    // (même ordre que dans le JS, donc même racine), puis ouverture du vote.
    function preparerVote() internal returns (VoteAnonyme vote) {
        json = vm.readFile("test/donnees/preuves-vote.json");
        uint256[] memory empreintes = vm.parseJsonUintArray(json, ".empreintes");

        vote = deployer();
        vm.prank(alice);
        vote.inscrire(empreintes[0], cheminAlice);
        vm.prank(bob);
        vote.inscrire(empreintes[1], cheminBob);
        vm.prank(carol);
        vote.inscrire(empreintes[2], cheminCarol);

        // Les preuves ont été faites avec scope = 0 : le groupe doit être le 0.
        assertEq(vote.GROUPE(), 0);
        // Le contrat a construit le même arbre que le JS.
        assertEq(semaphore.getMerkleTreeRoot(vote.GROUPE()), lirePreuve(".aliceOui").merkleTreeRoot);

        vm.warp(debut);
    }

    // Alice vote Oui. La transaction est envoyée par une autre adresse : voter() ne regarde
    // pas msg.sender, et l'événement ne contient ni adresse ni empreinte.
    function test_Voter_Valide() public {
        VoteAnonyme vote = preparerVote();
        ISemaphore.SemaphoreProof memory preuve = lirePreuve(".aliceOui");

        vm.expectEmit(address(vote));
        emit VoteAnonyme.AVote(0, preuve.nullifier);
        vm.prank(makeAddr("alice2"));
        vote.voter(preuve);

        assertEq(vote.resultats()[0], 1);
        assertEq(vote.resultats()[1], 0);
    }

    function test_Voter_DeuxVotes() public {
        VoteAnonyme vote = preparerVote();

        vote.voter(lirePreuve(".aliceOui"));
        vote.voter(lirePreuve(".bobNon"));

        assertEq(vote.resultats()[0], 1);
        assertEq(vote.resultats()[1], 1);
    }

    // R1 : Dave n'est pas inscrit. Sa preuve utilise une racine qui n'est pas celle du groupe.
    function test_R1_NonInscrit_Refuse() public {
        VoteAnonyme vote = preparerVote();

        vm.expectRevert(ISemaphore.Semaphore__MerkleTreeRootIsNotPartOfTheGroup.selector);
        vote.voter(lirePreuve(".daveNonInscrit"));
    }

    // R2 : Alice renvoie la même preuve. Le nullifier est déjà noté.
    function test_R2_MemePreuveDeuxFois_Refuse() public {
        VoteAnonyme vote = preparerVote();
        ISemaphore.SemaphoreProof memory preuve = lirePreuve(".aliceOui");

        vote.voter(preuve);
        vm.expectRevert(ISemaphore.Semaphore__YouAreUsingTheSameNullifierTwice.selector);
        vote.voter(preuve);

        assertEq(vote.resultats()[0], 1); // le 2e voix++ a été annulé
    }

    // R3 : option 2, alors qu'il n'y a que 0 (Oui) et 1 (Non).
    function test_R3_OptionInexistante_Refuse() public {
        VoteAnonyme vote = preparerVote();

        vm.expectRevert(VoteAnonyme.OptionInexistante.selector);
        vote.voter(lirePreuve(".aliceOptionInexistante"));
    }

    // R4 : avant dateDebut (pendant l'inscription).
    function test_R4_AvantDebut_Refuse() public {
        VoteAnonyme vote = preparerVote();
        vm.warp(debut - 1);

        vm.expectRevert(VoteAnonyme.VoteFerme.selector);
        vote.voter(lirePreuve(".aliceOui"));
    }

    // R4 : à dateFin (fin exclue).
    function test_R4_ADateFin_Refuse() public {
        VoteAnonyme vote = preparerVote();
        vm.warp(fin);

        vm.expectRevert(VoteAnonyme.VoteFerme.selector);
        vote.voter(lirePreuve(".aliceOui"));
    }

    // R6 : preuve valide d'Alice, mais pour le scope 1. Semaphore l'aurait acceptée (triche 5) :
    // VoteAnonyme la refuse.
    function test_R6_MauvaisScope_Refuse() public {
        VoteAnonyme vote = preparerVote();

        vm.expectRevert(VoteAnonyme.MauvaisScope.selector);
        vote.voter(lirePreuve(".aliceMauvaisScope"));
    }

    // Celui qui transporte le vote change l'option (Oui → Non) : la preuve ne vaut plus.
    function test_MessageModifie_Refuse() public {
        VoteAnonyme vote = preparerVote();
        ISemaphore.SemaphoreProof memory preuve = lirePreuve(".aliceOui");
        preuve.message = 1;

        vm.expectRevert(ISemaphore.Semaphore__InvalidProof.selector);
        vote.voter(preuve);
    }
}
