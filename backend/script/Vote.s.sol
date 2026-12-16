// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Script, console} from "forge-std/Script.sol";
import {Vote} from "../src/Vote.sol";

// Script de déploiement du contrat Vote.
// Un script n'est pas un test : il prépare de vraies transactions et peut les envoyer à un réseau.
// - sans --broadcast : simulation seulement, rien n'est envoyé ;
// - avec --broadcast : les transactions sont signées et envoyées au réseau donné par --rpc-url.
contract VoteScript is Script {
    function run() external returns (Vote vote) {
        // Les options du vote.
        string[] memory options = new string[](3);
        options[0] = "Rouge";
        options[1] = "Vert";
        options[2] = "Bleu";

        // Les votants : les comptes 1, 2 et 3 d'anvil (adresses fixes, les mêmes à chaque lancement).
        // Le compte 0 d'anvil sert d'administrateur : c'est lui qui déploie, il ne vote pas.
        address[] memory votants = new address[](3);
        // Les adresses sont celles des comptes d'anvil, qui sont fixes et connues à l'avance.
        // On pourrait aussi les récupérer dynamiquement avec vm.envAddress("VOTANT_1"), etc.
        /*
         vm.envAddress("PRIVATE_KEY_1") : l'idée est bonne, mais envAddress lit une adresse, pas une clé privée.
         Ça donnerait par exemple vm.envAddress("VOTANT_1"). On y reviendra à l'étape 6 : sur Sepolia, les votants
         ne seront pas les comptes d'anvil.
        */
        // `votants[0]` est le compte 1 d'anvil (le compte 0, l'administrateur, n'est pas dans la liste).
        votants[0] = 0x70997970C51812dc3A010C7d01b50e0d17dc79C8;
        // Les comptes 2 et 3 d'anvil.
        votants[1] = 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC;
        votants[2] = 0x90F79bf6EB2c4f870365E785982E1f101E93b906;

        /*
         D'où viennent ces adresses ? Au démarrage, anvil crée toujours les mêmes 10 comptes, chacun avec 10 000 ETH de test.
         Ils sont générés à partir d'une phrase secrète publique, la même pour tout le monde. Tu les verras s'afficher quand
         on lancera anvil :
            - compte 0 : 0xf39F…2266 → l'administrateur, qui déploie ;
            - comptes 1, 2, 3 : les trois votants.

         Comme on connaît aussi leurs clés privées (anvil les affiche), on pourra voter avec chacun d'eux depuis le terminal, avec cast.

         Différence avec les tests : dans les tests, on créait des adresses avec makeAddr("alice"), et vm.prank permettait
         de faire semblant d'être alice. Sur un vrai réseau, on ne peut pas faire semblant. Pour voter au nom d'une adresse,
         il faut sa clé privée. D'où l'intérêt des comptes d'anvil.
        */

        // Le vote ouvre dans 1 minute et dure 1 jour.
        // 'block.timestamp' : l'heure actuelle du bloc, en secondes depuis le 1er janvier 1970 (UTC).
        // 1 minutes de plus pour que le vote ne soit pas ouvert immédiatement car le script
        // lit l'heure au moment où il s'exécute. La transaction entre dans un bloc plus tard. Si dateDebut
        // valait exactement maintenant le bloc pourrait avoir une heure un peu plus grande, et V2 refuserait le déploiement.
        // La minute sert de marge de sécurité. Sur Sepolia, ou un bloc arrive toutes les 12 secondes, cette marge est encore plus utile.
        uint256 dateDebut = block.timestamp + 1 minutes;
        uint256 dateFin = dateDebut + 1 days;
        /*
         une fois le contrat déployé sur anvil, il faudra attendre une minute avant de pouvoir voter, sinon R4 répondra VoteNonOuvert.
         Anvil permet aussi d'avancer l'horloge, comme vm.warp dans les tests.
        */

        // Tout ce qui est entre startBroadcast et stopBroadcast devient une vraie transaction.
        vm.startBroadcast();
        vote = new Vote(dateDebut, dateFin, options, votants);
        vm.stopBroadcast();
        /*
         vm.startBroadcast() / vm.stopBroadcast() : le début et la fin de la zone enregistrée.
         Ici, il n'y a qu'une seule transaction : new Vote(...), le déploiement.
         vote = new Vote(...) : on garde le contrat déployé dans vote, la variable de retour de run().
        */
        // Affiche l'adresse du contrat déployé et les dates de début et de fin.
        console.log("Vote deploye a l'adresse:", address(vote));
        console.log("Debut:", dateDebut, "Fin:", dateFin);
        /*
          console.log : affiche l'adresse du contrat et les dates. Il est placé après stopBroadcast, mais même avant, il ne serait pas
          envoyé : c'est de l'affichage local. L'adresse est importante, car c'est elle qu'on donnera à cast pour voter.
        */

        /*
         Qui signe la transaction ? Le script ne le dit pas. On le choisit dans la commande, avec --private-key :
            forge script script/Vote.s.sol --rpc-url http://localhost:8545 --broadcast --private-key <clé du compte 0>
         Pour anvil, on donnera la clé du compte 0, l'administrateur. Sur Sepolia, ce sera la clé de ton propre portefeuille,
         et le script restera identique. Comme il ne contient aucune clé, on peut le mettre sur GitHub sans risque.

         Lien avec CONCEPTION.md : c'est le compte qui signe qui paie le déploiement (environ 1 million de gas ici,
         comme dans la simulation : Gas used: 1068100). Les votants, eux, ne paient rien à ce moment-là.
        */
    }
}
