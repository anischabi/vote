// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.23;

import {Script, console} from "forge-std/Script.sol";
import {ISemaphore} from "@semaphore-protocol/contracts/interfaces/ISemaphore.sol";
import {Hashes} from "@openzeppelin/contracts/utils/cryptography/Hashes.sol";
import {EntryPoint} from "@account-abstraction/contracts/core/EntryPoint.sol";
import {IEntryPoint} from "@account-abstraction/contracts/interfaces/IEntryPoint.sol";
import {SimpleAccountFactory} from "@account-abstraction/contracts/samples/SimpleAccountFactory.sol";
import {VoteAnonyme} from "../src/VoteAnonyme.sol";
import {VotePaymaster} from "../src/VotePaymaster.sol";

// Étape 11, sous-étape 2 : préparer anvil pour envoyer un vote par le vrai bundler (Alto).
// Déploie EntryPoint 0.7, SimpleAccountFactory, VoteAnonyme, VotePaymaster (+ dépôt de 1 ETH),
// puis inscrit Alice, Bob et Carol avec les empreintes de test/donnees/preuves-vote.json.
// Écrit les adresses dans erc4337-local.json (ignoré par git), lu par Alto et par le script JS.
//
// Avant : anvil NEUF (sans --state) dans un autre terminal, puis bash script/preparer-anvil.sh (Semaphore).
// Les preuves ZK du JSON ont été faites pour le groupe n° 0 : le vote doit être le premier groupe de Semaphore.
contract PreparerERC4337Script is Script {
    // Phrase des comptes d'anvil : publique, à ne JAMAIS utiliser sur un vrai réseau.
    string constant PHRASE = "test test test test test test test test test test test junk";
    // Adresse de Semaphore quand script/preparer-anvil.sh le déploie sur un anvil neuf.
    address constant SEMAPHORE = 0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0;

    // Gardés dans le contrat du script (et non en variables locales) pour éviter l'erreur « Stack too deep ».
    EntryPoint entryPoint;
    SimpleAccountFactory fabrique;
    VoteAnonyme vote;
    VotePaymaster paymaster;
    uint256 debut;

    // Comptes d'anvil : 0 = organisateur, 1 = Alice, 2 = Bob, 3 = Carol, 4 = Dave (autorisé, pas inscrit).
    function cle(uint32 numero) internal pure returns (uint256) {
        return vm.deriveKey(PHRASE, numero);
    }

    function run() external {
        require(SEMAPHORE.code.length > 0, "Semaphore absent : lancer d'abord bash script/preparer-anvil.sh");
        deployer();
        inscrire();
        ecrireAdresses();
    }

    // L'organisateur déploie les contrats et dépose 1 ETH pour le paymaster.
    function deployer() internal {
        // Le vote ouvre 20 secondes après le déploiement : assez pour inscrire Alice, Bob et Carol (quelques secondes),
        // et court pour ne pas attendre au moment de voter. La variable DELAI_OUVERTURE (en secondes) permet de le changer.
        debut = block.timestamp + vm.envOr("DELAI_OUVERTURE", uint256(20));
        string[] memory options = new string[](2);
        options[0] = "Oui";
        options[1] = "Non";

        vm.startBroadcast(cle(0));
        entryPoint = new EntryPoint();
        fabrique = new SimpleAccountFactory(IEntryPoint(address(entryPoint)));
        vote = new VoteAnonyme(ISemaphore(SEMAPHORE), "Vote de test ERC-4337", debut, debut + 1 days, options, racine());
        paymaster = new VotePaymaster(IEntryPoint(address(entryPoint)), address(vote), address(fabrique), 0.01 ether);
        paymaster.deposit{value: 1 ether}();
        vm.stopBroadcast();

        require(vote.GROUPE() == 0, "Le vote n'est pas le groupe 0 : relancer anvil neuf (sans --state)");
    }

    // Arbre de Merkle des 4 adresses autorisées (mêmes formules que les tests) :
    //              racine
    //            /        \
    //      noeudAB        noeudCD
    //      /    \         /    \
    //   Alice   Bob     Carol    Dave
    function racine() internal pure returns (bytes32) {
        return Hashes.commutativeKeccak256(noeud(1, 2), noeud(3, 4));
    }

    function noeud(uint32 a, uint32 b) internal pure returns (bytes32) {
        return Hashes.commutativeKeccak256(feuille(vm.addr(cle(a))), feuille(vm.addr(cle(b))));
    }

    // Alice, Bob et Carol s'inscrivent, dans le même ordre que js/preuves-vote.mjs (même groupe, même racine).
    function inscrire() internal {
        string memory json = vm.readFile("test/donnees/preuves-vote.json");
        uint256[] memory empreintes = vm.parseJsonUintArray(json, ".empreintes");
        bytes32[] memory chemin = new bytes32[](2);

        chemin[0] = feuille(vm.addr(cle(2))); // voisin d'Alice : Bob
        chemin[1] = noeud(3, 4);
        vm.broadcast(cle(1));
        vote.inscrire(empreintes[0], chemin);

        chemin[0] = feuille(vm.addr(cle(1))); // voisin de Bob : Alice
        vm.broadcast(cle(2));
        vote.inscrire(empreintes[1], chemin);

        chemin[0] = feuille(vm.addr(cle(4))); // voisin de Carol : Dave
        chemin[1] = noeud(1, 2);
        vm.broadcast(cle(3));
        vote.inscrire(empreintes[2], chemin);
    }

    // Les adresses, pour Alto et le script JS.
    function ecrireAdresses() internal {
        string memory obj = "deploiement";
        vm.serializeAddress(obj, "entryPoint", address(entryPoint));
        vm.serializeAddress(obj, "fabrique", address(fabrique));
        vm.serializeAddress(obj, "vote", address(vote));
        vm.serializeAddress(obj, "paymaster", address(paymaster));
        vm.serializeAddress(obj, "semaphore", SEMAPHORE);
        string memory sortie = vm.serializeUint(obj, "debut", debut);
        vm.writeJson(sortie, "erc4337-local.json");

        console.log("EntryPoint           :", address(entryPoint));
        console.log("SimpleAccountFactory :", address(fabrique));
        console.log("VoteAnonyme          :", address(vote));
        console.log("VotePaymaster        :", address(paymaster));
        console.log("Debut du vote        :", debut);
    }

    // Même calcul que VoteAnonyme.feuille.
    function feuille(address votant) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(votant))));
    }
}
