// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.23;

import {ISemaphore} from "@semaphore-protocol/contracts/interfaces/ISemaphore.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title Vote anonyme (Semaphore)
/// @notice Voir docs/conception/CONCEPTION-anonyme.md pour les règles et leur justification.
contract VoteAnonyme is EIP712 {
    // Erreurs de création (V1 à V4).
    error DateFinAvantDebut(); // V1
    error DateDebutPasDansLeFutur(); // V2
    error PasAssezOptions(); // V3
    error RacineVide(); // V4
    error TitreVide(); // V6 (V5 = adresse en double, vérifiée par la page)

    // Erreurs de publication de la liste (L1, L2).
    error PasOrganisateur(); // L1
    error InscriptionFermee(); // L2 et I1

    // Erreurs d'inscription (I2, I3). I4 est vérifiée par Semaphore (LeafAlreadyExists).
    error PasDansLaListe(); // I2
    error DejaInscrit(); // I3
    error MauvaiseSignature(); // I5 : inscription par signature, la signature ne vient pas du votant

    // Erreurs de vote (R3, R4, R6). R1 et R2 sont vérifiées par Semaphore.
    error OptionInexistante(); // R3
    error VoteFerme(); // R4
    error MauvaisScope(); // R6

    // La liste des adresses autorisées, publiée dans le journal (pas dans le stockage).
    // Une grande liste est publiée en plusieurs paquets, donc plusieurs événements.
    event ListeVotants(address[] adresses);

    // Une inscription : public, l'inscription n'est pas anonyme (le vote, lui, le sera).
    event Inscrit(address indexed votant, uint256 empreinte);

    // Un vote : l'option et le nullifier, mais AUCUNE adresse ni empreinte.
    event AVote(uint256 option, uint256 nullifier);

    // Le Semaphore utilisé : celui qu'on déploie sur anvil, ou celui qui existe déjà sur Sepolia.
    ISemaphore public immutable SEMAPHORE;
    // Numéro du groupe Semaphore de ce vote. Sert aussi de scope pour les preuves (R6).
    uint256 public immutable GROUPE;
    // Adresse qui a déployé le contrat : seule à pouvoir publier la liste (L1).
    address public immutable ORGANISATEUR;

    uint256 public immutable DATE_DEBUT;
    uint256 public immutable DATE_FIN;

    // Racine Merkle de la liste des adresses autorisées à s'inscrire.
    // Le contrat ne garde que la racine, pas la liste (P4).
    bytes32 public immutable RACINE_ADRESSES;

    // Le titre du vote (ex. « Élection du comité 2027 »), fixé à la création comme le reste.
    string public TITRE;

    string[] public options;
    // `voix[i]` compte les votes pour `options[i]`.
    uint256[] public voix;

    // Une adresse ne s'inscrit qu'une fois (I3).
    mapping(address => bool) public aInscrit;

    // Le message qu'Alice signe pour s'inscrire sans payer (standard EIP-712) : « j'inscris cette empreinte ».
    // Le domaine EIP-712 ajoute l'adresse de CE vote et le numéro du réseau : la signature ne vaut qu'ici.
    bytes32 public constant TYPE_INSCRIPTION = keccak256("Inscription(uint256 empreinte)");

    constructor(
        ISemaphore _semaphore,
        string memory _titre,
        uint256 _dateDebut,
        uint256 _dateFin,
        string[] memory _options,
        bytes32 _racineAdresses
    ) EIP712("VoteAnonyme", "1") {
        if (_dateFin <= _dateDebut) revert DateFinAvantDebut(); // V1
        // V2 : strictement dans le futur, pour laisser une période d'inscription.
        if (_dateDebut <= block.timestamp) revert DateDebutPasDansLeFutur();
        if (_options.length < 2) revert PasAssezOptions(); // V3
        if (_racineAdresses == bytes32(0)) revert RacineVide(); // V4
        if (bytes(_titre).length == 0) revert TitreVide(); // V6

        SEMAPHORE = _semaphore;
        ORGANISATEUR = msg.sender;
        DATE_DEBUT = _dateDebut;
        DATE_FIN = _dateFin;
        RACINE_ADRESSES = _racineAdresses;
        TITRE = _titre;
        options = _options;
        voix = new uint256[](_options.length);

        // Ce contrat appelle createGroup() : il devient l'admin du groupe, pas l'organisateur (R7).
        GROUPE = _semaphore.createGroup();
    }

    // Publie un paquet d'adresses de la liste. Ne décide de rien : c'est la racine qui
    // décide qui peut s'inscrire. Le frontend rassemble les paquets et compare la racine.
    // `calldata` : les adresses restent dans la transaction, sans copie en mémoire.
    function publierAdresses(address[] calldata paquet) external {
        if (msg.sender != ORGANISATEUR) revert PasOrganisateur(); // L1
        if (block.timestamp >= DATE_DEBUT) revert InscriptionFermee(); // L2
        emit ListeVotants(paquet);
    }

    // Alice échange son adresse contre une place anonyme dans le groupe. Elle envoie elle-même
    // la transaction, donc elle la paie. `empreinte` : hash de son secret Semaphore.
    // `chemin` : preuve de Merkle qui relie son adresse à la racine.
    function inscrire(uint256 empreinte, bytes32[] calldata chemin) external {
        _inscrire(msg.sender, empreinte, chemin);
    }

    // Inscription gratuite pour Alice : elle signe seulement le message EIP-712 (aucune transaction),
    // et n'importe qui envoie cet appel (la page, par ERC-4337, payé par le paymaster).
    // L'adresse d'Alice vient de la signature, pas de msg.sender.
    function inscrireParSignature(
        address votant,
        uint256 empreinte,
        bytes32[] calldata chemin,
        bytes calldata signature
    ) external {
        bytes32 resume = _hashTypedDataV4(keccak256(abi.encode(TYPE_INSCRIPTION, empreinte)));
        (address signataire, ECDSA.RecoverError erreur,) = ECDSA.tryRecoverCalldata(resume, signature);
        if (erreur != ECDSA.RecoverError.NoError || signataire != votant) revert MauvaiseSignature(); // I5
        _inscrire(votant, empreinte, chemin);
    }

    // Les vérifications communes aux deux inscriptions. `votant` = l'adresse autorisée qui s'inscrit.
    function _inscrire(address votant, uint256 empreinte, bytes32[] calldata chemin) internal {
        if (block.timestamp >= DATE_DEBUT) revert InscriptionFermee(); // I1
        if (aInscrit[votant]) revert DejaInscrit(); // I3
        if (!MerkleProof.verifyCalldata(chemin, RACINE_ADRESSES, feuille(votant))) {
            revert PasDansLaListe(); // I2
        }

        // Toutes nos vérifications sont faites : on enregistre, puis on appelle Semaphore.
        aInscrit[votant] = true;
        emit Inscrit(votant, empreinte);
        // I4 : Semaphore refuse une empreinte déjà dans le groupe (ou nulle).
        SEMAPHORE.addMember(GROUPE, empreinte);
    }

    // Vote anonyme. La preuve dit « un membre du groupe vote preuve.message », sans dire lequel.
    // On ne regarde JAMAIS msg.sender : le vote peut être envoyé par n'importe quelle adresse.
    function voter(ISemaphore.SemaphoreProof calldata preuve) external {
        // R4 : le vote est ouvert. Début inclus, fin exclue.
        if (block.timestamp < DATE_DEBUT || block.timestamp >= DATE_FIN) revert VoteFerme();
        // R6 : la preuve est faite pour CE vote. Sinon, une preuve d'un autre scope
        // aurait un autre nullifier, et Alice pourrait voter deux fois (triche 5, étape 7).
        if (preuve.scope != GROUPE) revert MauvaisScope();
        // R3 : l'option existe.
        if (preuve.message >= options.length) revert OptionInexistante();

        voix[preuve.message]++;
        emit AVote(preuve.message, preuve.nullifier);
        // R1 (membre du groupe) et R2 (nullifier jamais vu). Si Semaphore refuse,
        // toute la transaction est annulée, y compris le voix++ ci-dessus.
        SEMAPHORE.validateProof(GROUPE, preuve);
    }

    // Feuille de l'arbre des adresses, au format standard d'OpenZeppelin (le même en JS) :
    // hachée deux fois, pour qu'un nœud intérieur ne puisse pas se faire passer pour une feuille.
    function feuille(address votant) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(votant))));
    }

    function nbOptions() external view returns (uint256) {
        return options.length;
    }

    // Tous les compteurs en un seul appel : `resultats()[i]` = voix de `options[i]`.
    function resultats() external view returns (uint256[] memory) {
        return voix;
    }
}
