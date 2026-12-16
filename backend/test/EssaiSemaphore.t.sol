// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.23;

import {Test} from "forge-std/Test.sol";
import {Semaphore} from "@semaphore-protocol/contracts/Semaphore.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {ISemaphore} from "@semaphore-protocol/contracts/interfaces/ISemaphore.sol";
import {ISemaphoreGroups} from "@semaphore-protocol/contracts/interfaces/ISemaphoreGroups.sol";
import {LeafAlreadyExists} from "@zk-kit/lean-imt.sol/InternalLeanIMT.sol";

// Essai de Semaphore, première version : on déploie Semaphore,
// on crée un groupe et on y inscrit 3 membres. Pas encore de preuve.
contract EssaiSemaphoreTest is Test {
    Semaphore semaphore;
    uint256 groupe;

    function setUp() public {
        // Le vérificateur contrôle les preuves ZK ; Semaphore s'en sert.
        SemaphoreVerifier verificateur = new SemaphoreVerifier();
        semaphore = new Semaphore(ISemaphoreVerifier(address(verificateur)));

        // Un groupe = une liste d'inscrits. Ce contrat de test en est l'administrateur.
        groupe = semaphore.createGroup();
    }

    function test_InscrireTroisMembres() public {
        // Une inscription = l'empreinte (identity commitment) d'un membre.
        // Ici des nombres au hasard ; les vraies empreintes viendront de la bibliothèque JS.
        semaphore.addMember(groupe, 111);
        semaphore.addMember(groupe, 222);
        semaphore.addMember(groupe, 333);

        assertEq(semaphore.getMerkleTreeSize(groupe), 3);
        assertTrue(semaphore.hasMember(groupe, 222));
        assertFalse(semaphore.hasMember(groupe, 444));

        // La racine de l'arbre de Merkle résume les 3 inscrits.
        assertTrue(semaphore.getMerkleTreeRoot(groupe) != 0);
    }

    // Lit test/donnees/preuve.json (écrit par js/preuve.mjs) :
    // les 3 empreintes et la preuve d'Alice.
    function lireDonnees()
        internal
        view
        returns (uint256[] memory empreintes, ISemaphore.SemaphoreProof memory preuve)
    {
        string memory json = vm.readFile("test/donnees/preuve.json");
        empreintes = vm.parseJsonUintArray(json, ".empreintes");
        preuve = lirePreuve(json, ".preuve");
    }

    // Lit une preuve du JSON. cle = ".preuve" ou ".preuveAutreScope".
    function lirePreuve(string memory json, string memory cle)
        internal
        pure
        returns (ISemaphore.SemaphoreProof memory preuve)
    {
        preuve.merkleTreeDepth = vm.parseJsonUint(json, string.concat(cle, ".merkleTreeDepth"));
        preuve.merkleTreeRoot = vm.parseJsonUint(json, string.concat(cle, ".merkleTreeRoot"));
        preuve.nullifier = vm.parseJsonUint(json, string.concat(cle, ".nullifier"));
        preuve.message = vm.parseJsonUint(json, string.concat(cle, ".message"));
        preuve.scope = vm.parseJsonUint(json, string.concat(cle, ".scope"));

        // Les 8 nombres de la preuve ZK elle-même.
        uint256[] memory points = vm.parseJsonUintArray(json, string.concat(cle, ".points"));
        for (uint256 i = 0; i < 8; i++) {
            preuve.points[i] = points[i];
        }
    }

    function test_PreuveValide_Acceptee() public {
        (uint256[] memory empreintes, ISemaphore.SemaphoreProof memory preuve) = lireDonnees();

        // On inscrit les 3 mêmes empreintes que dans le script JS :
        // le contrat construit donc le même arbre, avec la même racine.
        semaphore.addMembers(groupe, empreintes);
        assertEq(semaphore.getMerkleTreeRoot(groupe), preuve.merkleTreeRoot);

        // Semaphore vérifie la preuve puis note le nullifier.
        // Si la preuve était fausse, l'appel annulerait (revert) et le test échouerait.
        semaphore.validateProof(groupe, preuve);
    }

    // Triche 1 : Alice renvoie la même preuve pour voter une 2e fois.
    function test_Triche1_MemePreuveDeuxFois_Refuse() public {
        (uint256[] memory empreintes, ISemaphore.SemaphoreProof memory preuve) = lireDonnees();
        semaphore.addMembers(groupe, empreintes);

        // 1er envoi : accepté, et le nullifier d'Alice est noté.
        semaphore.validateProof(groupe, preuve);

        // 2e envoi : le nullifier est déjà noté, donc refus.
        vm.expectRevert(ISemaphore.Semaphore__YouAreUsingTheSameNullifierTwice.selector);
        semaphore.validateProof(groupe, preuve);
    }

    // Triche 2 : on garde la preuve d'Alice mais on change son choix (1 → 2).
    // Ex. : un relayeur malhonnête qui modifie le vote qu'il transporte.
    function test_Triche2_MessageModifie_Refuse() public {
        (uint256[] memory empreintes, ISemaphore.SemaphoreProof memory preuve) = lireDonnees();
        semaphore.addMembers(groupe, empreintes);

        // La preuve a été calculée avec message = 1 : elle ne vaut plus pour 2.
        preuve.message = 2;

        vm.expectRevert(ISemaphore.Semaphore__InvalidProof.selector);
        semaphore.validateProof(groupe, preuve);
    }

    // Triche 3 : Alice n'est pas inscrite, mais elle a fabriqué sa preuve
    // avec son propre arbre où elle s'est ajoutée (Alice, Bob, Carol).
    function test_Triche3_NonInscrit_Refuse() public {
        (uint256[] memory empreintes, ISemaphore.SemaphoreProof memory preuve) = lireDonnees();

        // Le contrat n'inscrit que Bob et Carol.
        semaphore.addMember(groupe, empreintes[1]);
        semaphore.addMember(groupe, empreintes[2]);

        // L'arbre du contrat n'a donc pas la même racine que celui de la preuve.
        assertTrue(semaphore.getMerkleTreeRoot(groupe) != preuve.merkleTreeRoot);

        vm.expectRevert(ISemaphore.Semaphore__MerkleTreeRootIsNotPartOfTheGroup.selector);
        semaphore.validateProof(groupe, preuve);
    }

    // Triche 4 : Alice revote avec nullifier + r (faille connue des anciens vérificateurs snarkjs).
    // r = taille du « corps » des calculs ZK : pour le circuit, nullifier + r = nullifier,
    // mais pour la liste des nullifiers déjà utilisés, c'est un nombre différent.
    function test_Triche4_NullifierPlusR_Refuse() public {
        uint256 r = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

        (uint256[] memory empreintes, ISemaphore.SemaphoreProof memory preuve) = lireDonnees();
        semaphore.addMembers(groupe, empreintes);

        // 1er vote : accepté, le nullifier est noté.
        semaphore.validateProof(groupe, preuve);

        // 2e vote : même preuve, nullifier + r. Il n'est pas dans la liste,
        // mais le vérificateur refuse toute entrée >= r (checkField).
        preuve.nullifier = preuve.nullifier + r;

        vm.expectRevert(ISemaphore.Semaphore__InvalidProof.selector);
        semaphore.validateProof(groupe, preuve);
    }

    // Triche 5 (RÉUSSIT) : Alice vote 2 fois dans le même groupe avec 2 scopes (42 et 43).
    // Semaphore accepte n'importe quel scope : c'est à VoteAnonyme de refuser un scope
    // différent de son numéro de vote.
    function test_Triche5_DeuxScopes_AccepteParSemaphore() public {
        (uint256[] memory empreintes, ISemaphore.SemaphoreProof memory preuve42) = lireDonnees();
        ISemaphore.SemaphoreProof memory preuve43 =
            lirePreuve(vm.readFile("test/donnees/preuve.json"), ".preuveAutreScope");
        semaphore.addMembers(groupe, empreintes);

        // Deux tickets différents pour la même Alice.
        assertTrue(preuve42.nullifier != preuve43.nullifier);

        // Les deux votes sont acceptés : aucun revert.
        semaphore.validateProof(groupe, preuve42);
        semaphore.validateProof(groupe, preuve43);
    }

    // Triche 6 : Mallory, qui n'est pas l'admin du groupe, essaie d'inscrire
    // sa propre empreinte pour pouvoir voter ensuite.
    function test_Triche6_InscriptionParNonAdmin_Refuse() public {
        address mallory = makeAddr("mallory");

        // L'appel suivant est envoyé par Mallory (comme à l'étape 2 avec les votants).
        vm.prank(mallory);
        vm.expectRevert(ISemaphoreGroups.Semaphore__CallerIsNotTheGroupAdmin.selector);
        semaphore.addMember(groupe, 999);

        // Le groupe est resté vide.
        assertEq(semaphore.getMerkleTreeSize(groupe), 0);
    }

    // Triche 7 : l'admin inscrit deux fois la même empreinte (erreur ou fraude),
    // ce qui donnerait 2 places dans l'arbre à la même personne.
    function test_Triche7_MemeEmpreinteDeuxFois_Refuse() public {
        semaphore.addMember(groupe, 111);

        // L'erreur vient de la bibliothèque de l'arbre (zk-kit), pas de Semaphore.
        vm.expectRevert(LeafAlreadyExists.selector);
        semaphore.addMember(groupe, 111);

        assertEq(semaphore.getMerkleTreeSize(groupe), 1);
    }

    // Test 8 (pas une triche) : Bob envoie la preuve d'Alice à sa place.
    // Semaphore ne regarde pas l'expéditeur (msg.sender) : c'est ce qui permet
    // un relayeur ou un portefeuille jetable, pour que l'adresse d'Alice n'apparaisse pas.
    function test_PreuveEnvoyeeParUnAutre_Acceptee() public {
        (uint256[] memory empreintes, ISemaphore.SemaphoreProof memory preuve) = lireDonnees();
        semaphore.addMembers(groupe, empreintes);

        // Bob n'est même pas inscrit : il ne fait que transporter la preuve.
        address bob = makeAddr("bob");
        vm.prank(bob);
        semaphore.validateProof(groupe, preuve);
    }
}
