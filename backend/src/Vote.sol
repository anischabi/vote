// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

/// @title Vote naïf (sans anonymat)
/// @notice Voir docs/conception/CONCEPTION.md pour les règles et leur justification.
contract Vote {
    // Erreurs de création (V1 à V5).
    // Une erreur nommée par règle : les tests vérifient que c'est la bonne qui est levée.
    error DateFinAvantDebut(); // V1
    error DateDebutPassee(); // V2
    error PasAssezOptions(); // V3
    error AucunVotant(); // V4
    error VotantEnDouble(address votant); // V5

    // Erreurs de vote (R1 à R4).
    error PasVotant(); // R1
    error DejaVote(); // R2
    error OptionInexistante(); // R3
    error VoteNonOuvert(); // R4

    // Événement émis à chaque vote : une entrée dans le journal de la transaction,
    // facile à suivre pour les applications et les observateurs.
    // `indexed` : permet de filtrer le journal par votant.
    event AVote(address indexed votant, uint256 option);

    // Variables de stockage du contrat, accessibles par toutes les fonctions.
    // `immutable` : fixé une seule fois dans le constructeur, puis impossible à modifier.
    // `public` : Solidity crée automatiquement une fonction de lecture, ex. `DATE_DEBUT()`.

    // variable de stockage pour la date de début du vote (timestamp Unix).
    uint256 public immutable DATE_DEBUT;
    uint256 public immutable DATE_FIN;

    // variable de stockage pour les options de vote.
    // C'est une liste de chaînes de caractères identifiées par leur indice (0, 1, 2...).
    string[] public options;

    // Les votants sont stockés deux fois, pour deux usages différents :
    // - `votants` permet de lister tout le monde (transparence, voir P1) ;
    // - `estVotant` permet de vérifier rapidement si une adresse peut voter.
    //   Un mapping ne peut pas être parcouru, d'où la liste en plus.

    // liste des votants ou chaque votant est une adresse Ethereum.
    address[] public votants;
    // mapping qui indique si une adresse est effectivement un votant.
    mapping(address => bool) public estVotant;

    // Nombre de voix par option : `voix[i]` compte les votes pour `options[i]`.
    uint256[] public voix;
    // Indique si une adresse a déjà voté (R2).
    mapping(address => bool) public aVote;

    // Exécuté une seule fois, au déploiement. Si une vérification échoue,
    // `revert` annule tout : le contrat n'est pas créé.
    // `memory` : les paramètres sont des copies temporaires, effacées après l'appel.
    constructor(uint256 _dateDebut, uint256 _dateFin, string[] memory _options, address[] memory _votants) {
        // Vérifications que la date de fin est apres la date de début.
        if (_dateFin <= _dateDebut) revert DateFinAvantDebut();
        // `block.timestamp` : l'heure du bloc qui contient le déploiement.
        // Vérification que la date de début est dans le futur.
        if (_dateDebut < block.timestamp) revert DateDebutPassee();
        // Vérification qu'il y a au moins deux options
        if (_options.length < 2) revert PasAssezOptions();
        // Vérification qu'il y a au moins un votant
        if (_votants.length == 0) revert AucunVotant();

        // Affectation du parametre de la date de debut à la variable de stockage du contrat.
        DATE_DEBUT = _dateDebut;
        // Affectation du parametre de la date de fin à la variable de stockage du contrat.
        DATE_FIN = _dateFin;
        // Copie de la liste temporaire (memory) vers le stockage permanent du contrat.
        // Les options passées en paramètre sont copiées dans la variable de stockage `options`.
        options = _options;
        // Un compteur à 0 par option.
        voix = new uint256[](_options.length);

        // Vérification que chaque votant passé en paramètre est unique (V5) et ajout à la liste.
        for (uint256 i = 0; i < _votants.length; i++) {
            // Contient l'adresse du votant en cours de traitement pris de la liste fourni à la création.
            address votant = _votants[i];
            // estVotant[votant] est false par défaut pour toute adresse non encore vue, donc la première fois ça passe.
            if (estVotant[votant]) revert VotantEnDouble(votant);
            // Marque l'adresse comme votant
            estVotant[votant] = true;
            // Ajoute l'adresse à la liste des votants, pour pouvoir la lister (P1).
            votants.push(votant);
        }
    }

    // Vote pour l'option numéro `option`. `msg.sender` est l'adresse qui appelle la fonction.
    function voter(uint256 option) external {
        // R4 : le vote est ouvert. Début inclus, fin exclue.
        // Verification de la date de début et de fin du vote.
        if (block.timestamp < DATE_DEBUT || block.timestamp >= DATE_FIN) revert VoteNonOuvert();
        // R1 : l'appelant fait partie de la liste des votants.
        // estVotant[msg.sender] vaut false par défaut pour toute adresse non encore vue,
        // donc la première fois ça passe.
        if (!estVotant[msg.sender]) revert PasVotant();
        // R2 : il n'a pas encore voté.
        // aVote[msg.sender] vaut false par défaut pour toute adresse non encore vue,
        // donc la première fois ça passe.
        if (aVote[msg.sender]) revert DejaVote();
        // R3 : l'option existe. Sans ce test, `voix[option]` échouerait quand même,
        // mais avec une erreur générique (Panic) au lieu d'une erreur claire.
        // `options.length` est le nombre d'options, donc l'indice maximum est `options.length - 1`.
        if (option >= options.length) revert OptionInexistante();

        // Tout est OK, on enregistre le vote.
        // On marque l'appelant comme ayant voté
        aVote[msg.sender] = true;
        // On incrémente le compteur de votes pour l'option choisie.
        voix[option]++;
        // On émet un événement pour signaler le vote, avec l'adresse de l'appelant et l'option choisie.
        emit AVote(msg.sender, option);
    }

    // `external` : appelable seulement de l'extérieur du contrat.
    // `view` : lit le stockage sans le modifier, donc gratuit à appeler hors transaction.
    function nbOptions() external view returns (uint256) {
        return options.length;
    }

    function nbVotants() external view returns (uint256) {
        return votants.length;
    }

    // Tous les compteurs en un seul appel : `resultats()[i]` = voix de `options[i]`.
    // Le getter automatique de `voix` ne renvoie qu'une case à la fois.
    function resultats() external view returns (uint256[] memory) {
        return voix;
    }
}
