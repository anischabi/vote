// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.23;

import {Script, console} from "forge-std/Script.sol";
import {EntryPoint} from "@account-abstraction/contracts/core/EntryPoint.sol";
import {IEntryPoint} from "@account-abstraction/contracts/interfaces/IEntryPoint.sol";
import {SimpleAccountFactory} from "@account-abstraction/contracts/samples/SimpleAccountFactory.sol";

// Déploie sur anvil les deux contrats ERC-4337 communs à tous les votes : EntryPoint 0.7 et SimpleAccountFactory.
// Sur un vrai réseau, ils existent déjà (adresses officielles) : ce script sert seulement en local.
// Lancé par npm run dev (script/demarrer.mjs), juste après Semaphore : sur un anvil neuf, les adresses sont
// donc toujours les mêmes (celles de frontend/src/config.ts).
// --disable-code-size-limit obligatoire : EntryPoint, compilé sans optimiseur, dépasse 24 576 octets.
contract DeployERC4337Script is Script {
    function run() external returns (EntryPoint entryPoint, SimpleAccountFactory fabrique) {
        vm.startBroadcast();

        entryPoint = new EntryPoint();
        fabrique = new SimpleAccountFactory(IEntryPoint(address(entryPoint)));

        vm.stopBroadcast();

        console.log("EntryPoint           :", address(entryPoint));
        console.log("SimpleAccountFactory :", address(fabrique));
    }
}
