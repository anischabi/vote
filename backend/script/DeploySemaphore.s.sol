// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.23;

import {Script, console} from "forge-std/Script.sol";
import {Semaphore} from "@semaphore-protocol/contracts/Semaphore.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";

// Étape 7, option B : déployer Semaphore sur anvil, pour que js/envoi.mjs lui envoie une vraie preuve.
// La bibliothèque PoseidonT3 (hachage de l'arbre) est déployée automatiquement par Foundry avant Semaphore.
contract DeploySemaphoreScript is Script {
    function run() external returns (Semaphore semaphore) {
        vm.startBroadcast();

        SemaphoreVerifier verificateur = new SemaphoreVerifier();
        semaphore = new Semaphore(ISemaphoreVerifier(address(verificateur)));

        vm.stopBroadcast();

        console.log("SemaphoreVerifier :", address(verificateur));
        console.log("Semaphore         :", address(semaphore));
    }
}
