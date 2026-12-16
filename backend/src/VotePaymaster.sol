// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.23;

import {BasePaymaster} from "@account-abstraction/contracts/core/BasePaymaster.sol";
import {IEntryPoint} from "@account-abstraction/contracts/interfaces/IEntryPoint.sol";
import {PackedUserOperation} from "@account-abstraction/contracts/interfaces/PackedUserOperation.sol";
import {SimpleAccount} from "@account-abstraction/contracts/samples/SimpleAccount.sol";
import {_packValidationData} from "@account-abstraction/contracts/core/Helpers.sol";
import {VoteAnonyme} from "./VoteAnonyme.sol";

/// @title Paymaster d'un vote (ERC-4337, version 0.7)
/// @notice Paie les frais d'une inscription ou d'un vote envoyés par un compte neuf, avec l'argent déposé
///         par l'organisateur dans l'EntryPoint. Un paymaster par vote : chaque vote a son propre dépôt.
/// @dev BasePaymaster fournit déjà : entryPoint, owner (l'adresse qui déploie), deposit(), withdrawTo().
///      Voir docs/notions/vote-anonyme-gratuit.tex, partie 2.
contract VotePaymaster is BasePaymaster {
    // Vérification 4 : la UserOperation doit appeler voter() ou inscrireParSignature() de ce vote, et rien d'autre.
    error AppelNonPaye();
    // Vérification 5 : la UserOperation doit créer son compte de vote avec la fabrique.
    error MauvaiseFabrique();
    // Vérification 6 : les frais maximaux doivent rester sous le plafond.
    error CoutTropEleve();

    // Le seul vote payé.
    address public immutable VOTE;
    // La fabrique des comptes de vote (SimpleAccountFactory).
    address public immutable FABRIQUE;
    // Plafond des frais d'une UserOperation, en wei (gas maximal × prix maximal du gas).
    uint256 public immutable COUT_MAX;
    // Dates du vote, lues dans VoteAnonyme.sol au déploiement : l'EntryPoint refuse une UserOperation hors de ces dates.
    uint48 public immutable VALIDE_APRES; // = DATE_DEBUT du vote
    uint48 public immutable VALIDE_JUSQUA; // = DATE_FIN - 1 (VoteAnonyme refuse à partir de DATE_FIN)
    // Inscription gratuite : payée seulement avant le vote (VoteAnonyme refuse l'inscription à partir de DATE_DEBUT).
    uint48 public immutable INSCRIPTION_JUSQUA; // = DATE_DEBUT - 1

    constructor(IEntryPoint _entryPoint, address _vote, address _fabrique, uint256 _coutMax)
        BasePaymaster(_entryPoint)
    {
        VOTE = _vote;
        FABRIQUE = _fabrique;
        COUT_MAX = _coutMax;
        // uint48 suffit pour une date en secondes (jusqu'à l'an 8 millions environ).
        // forge-lint: disable-next-line(unsafe-typecast)
        VALIDE_APRES = uint48(VoteAnonyme(_vote).DATE_DEBUT());
        // forge-lint: disable-next-line(unsafe-typecast)
        VALIDE_JUSQUA = uint48(VoteAnonyme(_vote).DATE_FIN() - 1);
        // forge-lint: disable-next-line(unsafe-typecast)
        INSCRIPTION_JUSQUA = uint48(VoteAnonyme(_vote).DATE_DEBUT() - 1);
    }

    /// @dev Appelée par l'EntryPoint (étape 12), après la création du compte et la vérification de la signature.
    ///      Une erreur ici refuse la UserOperation : rien n'est payé, rien n'est exécuté.
    function _validatePaymasterUserOp(PackedUserOperation calldata userOp, bytes32, uint256 maxCost)
        internal
        view
        override
        returns (bytes memory context, uint256 validationData)
    {
        // Vérification 4 : callData = execute(VOTE, 0, voter(...)) ou execute(VOTE, 0, inscrireParSignature(...)).
        // execute est la fonction du compte (SimpleAccount) qui fait l'appel demandé.
        if (userOp.callData.length < 4 || bytes4(userOp.callData[:4]) != SimpleAccount.execute.selector) {
            revert AppelNonPaye();
        }
        (address dest, uint256 value, bytes memory func) = abi.decode(userOp.callData[4:], (address, uint256, bytes));
        if (dest != VOTE || value != 0 || func.length < 4) revert AppelNonPaye();
        // Chaque appel a ses dates : l'inscription avant le vote, le vote pendant le vote.
        uint48 apres;
        uint48 jusqua;
        if (bytes4(func) == VoteAnonyme.voter.selector) {
            (apres, jusqua) = (VALIDE_APRES, VALIDE_JUSQUA);
        } else if (bytes4(func) == VoteAnonyme.inscrireParSignature.selector) {
            (apres, jusqua) = (0, INSCRIPTION_JUSQUA);
        } else {
            revert AppelNonPaye();
        }

        // Vérification 5 : initCode = adresse de la fabrique (20 octets) + données de création.
        // Un initCode vide veut dire que le compte existait avant la UserOperation : son code peut venir
        // d'ailleurs (un contrat de Mallory qui gaspille du gas aux frais de l'organisation), il est refusé.
        if (userOp.initCode.length < 20 || address(bytes20(userOp.initCode[:20])) != FABRIQUE) {
            revert MauvaiseFabrique();
        }

        // Vérification 6 : maxCost est calculé par l'EntryPoint (limites de gas × prix maximal du gas).
        // C'est le montant le plus élevé que l'EntryPoint peut prendre dans le dépôt pour cette UserOperation.
        if (maxCost > COUT_MAX) revert CoutTropEleve();

        // Contexte vide : l'EntryPoint n'appelle pas postOp.
        // validationData = accepté (false = pas d'échec), valide seulement entre `apres` et `jusqua`.
        // Hors des dates, l'EntryPoint refuse la UserOperation avant l'exécution (erreur AA32) : rien n'est payé.
        return ("", _packValidationData(false, jusqua, apres));
    }
}
