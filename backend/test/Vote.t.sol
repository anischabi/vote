// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

// Importation de la bibliothèque de test Forge Standard Library (forge-std).
import {Test} from "forge-std/Test.sol";
// `console.log` : affichage dans le terminal pendant les tests (visible avec -vv).
import {console} from "forge-std/console.sol";
// Importation du contrat Vote à tester.
import {Vote} from "../src/Vote.sol";

// un contrat de test est un contrat Solidity qui hérite de `Test` (forge-std).
contract VoteCreationTest is Test {
    // ========================= QUESTIONS ANIS ========================= //

    // questions anis : d'ou vient vm ? c'est un objet global de forge-std, qui permet
    // de manipuler l'environnement de test (ex. block.timestamp, block.number, etc.)
    // et de vérifier les erreurs attendues (vm.expectRevert()).

    // questions anis : test_V5_DoublonAdjacent_Refuse() utilise abi.encodeWithSelector()
    // pour encoder l'appel de l'erreur VotantEnDouble(). je n'ai pas compris cette partie.

    // ============= VARIABLES DE STOCKAGE DU CONTRAT DE TEST ================= //

    // constante pour fixer l'heure du bloc à un moment connu, pour les tests.
    uint256 constant MAINTENANT = 1_000_000;

    // Variables de stockage pour les paramètres du vote, modifiées par chaque test.
    uint256 dateDebut;
    uint256 dateFin;
    string[] options;
    address[] votants;

    // Adresses de test pour les votants.
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    // ============= INITIALISATION DE L'ENVIRONMENT DE TEST ==================== //

    // `setUp()` est exécuté avant chaque test, pour initialiser les paramètres.
    // Paramètres valides par défaut : chaque test n'en modifie qu'un seul.
    // setUp() est une fonction publique, mais elle n'est pas un test : elle ne commence
    //pas par `test_`.
    function setUp() public {
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(MAINTENANT);
        // dateDebut est dans le futur.
        dateDebut = MAINTENANT + 1 days;
        // dateFin est 7 jours après dateDebut.
        dateFin = dateDebut + 7 days;
        // Deux options de vote : "Oui" et "Non".
        options = ["Oui", "Non"];
        // Trois votants : alice, bob et carol.
        votants = [alice, bob, carol];
    }

    // Fonction interne pour créer un contrat Vote avec les paramètres actuels.
    // `internal` : accessible seulement depuis ce contrat (VoteCreationTest) et ses
    // enfants. Retourne un contrat Vote, pour pouvoir vérifier ses variables de stockage.
    // `new Vote(...)` : déploie un nouveau contrat Vote avec les paramètres donnés.
    function creer() internal returns (Vote) {
        return new Vote(dateDebut, dateFin, options, votants);
    }

    //=========================== FONCTIONS DE TEST ========================= //

    // Test de création valide : vérifie que les variables de stockage sont correctes.
    function test_CreationValide() public {
        // Création d'un contrat Vote avec les paramètres valides par défaut.
        Vote vote = creer();
        // Vérification que les variables de stockage sont correctes.
        assertEq(vote.DATE_DEBUT(), dateDebut);
        assertEq(vote.DATE_FIN(), dateFin);
        assertEq(vote.nbOptions(), 2);
        assertEq(vote.options(0), "Oui");
        assertEq(vote.options(1), "Non");
        assertEq(vote.nbVotants(), 3);
        assertEq(vote.votants(0), alice);
        assertTrue(vote.estVotant(alice));
        assertTrue(vote.estVotant(bob));
        assertTrue(vote.estVotant(carol));
        // Vérification qu'une adresse non votante n'est pas reconnue comme votante.
        assertFalse(vote.estVotant(makeAddr("intrus")));
    }

    // ========================= VERIFICATION REGLE V1 ========================= //

    // Verification de la règle V1 lorsque la date de fin est égale à la date de début :
    // doit échouer avec l'erreur DateFinAvantDebut().
    function test_V1_DateFinEgaleDebut_Refuse() public {
        // dateFin = dateDebut, donc la condition _dateFin <= _dateDebut est vraie dans
        // le constructeur du contrat Vote. Change les paramètres qui seront passé a la
        // fonction creer() pour provoquer l'erreur DateFinAvantDebut().
        dateFin = dateDebut;
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur donnée.
        // `Vote.DateFinAvantDebut.selector` est l'identifiant unique de l'erreur
        //DateFinAvantDebut() dans le contrat Vote.
        vm.expectRevert(Vote.DateFinAvantDebut.selector);
        // Appel de la fonction creer() qui doit échouer avec l'erreur attendue.
        // `creer()` déploie un nouveau contrat Vote.
        creer();
    }

    // verification de la regle V1 lorsque la date de fin est avant la date de début :
    // doit échouer avec l'erreur DateFinAvantDebut().
    function test_V1_DateFinAvantDebut_Refuse() public {
        // dateFin est avant dateDebut, donc la condition _dateFin <= _dateDebut est
        // vraie dans le constructeur du contrat Vote.
        // change les paramètres qui seront passé a la fonction creer() pour provoquer
        // l'erreur DateFinAvantDebut().
        dateFin = dateDebut - 1;
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.DateFinAvantDebut.selector` est l'identifiant unique de l'erreur
        // DateFinAvantDebut() dans le contrat Vote.
        vm.expectRevert(Vote.DateFinAvantDebut.selector);
        // Appel de la fonction creer() qui doit échouer avec l'erreur attendue.
        // `creer()` déploie un nouveau contrat Vote.
        creer();
    }

    // verification de la regle V1 lorsque la date de fin est une seconde apres la date
    // de début : doit réussir.
    function test_V1_DateFinUneSecondeApres_Accepte() public {
        // dateFin est une seconde apres dateDebut, donc la condition _dateFin <=
        // _dateDebut est fausse dans le constructeur du contrat Vote. Change les
        // paramètres qui seront passés à la fonction creer() pour vérifier qu'il n'y a
        // pas d'erreur DateFinAvantDebut() à la limite de la règle.
        dateFin = dateDebut + 1;
        // Appel de la fonction creer() qui doit réussir.
        creer();
    }

    // ========================= VERIFICATION REGLE V2 ========================= //

    // verification de la regle v2 lorsque la date de début est dans le passé :
    // doit échouer avec l'erreur DateDebutPassee().
    function test_V2_DateDebutDansLePasse_Refuse() public {
        // dateDebut est dans le passé, donc la condition _dateDebut < block.timestamp
        // est vraie dans le constructeur du contrat Vote. change les paramètres qui
        // seront passé a la fonction creer() pour provoquer l'erreur DateDebutPassee().
        dateDebut = MAINTENANT - 1;
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.DateDebutPassee.selector` est l'identifiant unique de l'erreur
        // DateDebutPassee() dans le contrat Vote.
        vm.expectRevert(Vote.DateDebutPassee.selector);
        // Appel de la fonction creer() qui doit échouer avec l'erreur attendue.
        creer();
    }

    // verification de la regle v2 lorsque la date de debut est exactement maintenant:
    // doit réussir.
    function test_V2_DateDebutMaintenant_Accepte() public {
        // dateDebut est exactement maintenant, donc la condition _dateDebut < block.timestamp
        // est fausse dans le constructeur du contrat Vote. Change les paramètres qui
        // seront passés à la fonction creer() pour vérifier qu'il n'y a pas d'erreur
        // DateDebutPassee() à la limite de la règle.
        dateDebut = MAINTENANT;
        // Appel de la fonction creer() qui doit réussir.
        creer();
    }

    // ========================= VERIFICATION REGLE V3 ========================= //

    // verfication de la regle V3 lorsque la liste d'options est vide : doit échouer
    // avec l'erreur PasAssezOptions().
    function test_V3_AucuneOption_Refuse() public {
        // options est vide, donc la condition _options.length < 2 est vraie dans le
        // constructeur du contrat Vote. Change les paramètres qui seront passé a la
        // fonction creer() pour provoquer l'erreur PasAssezOptions().
        delete options;
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.PasAssezOptions.selector` est l'identifiant unique de l'erreur
        // PasAssezOptions() dans le contrat Vote.
        vm.expectRevert(Vote.PasAssezOptions.selector);
        // Appel de la fonction creer() qui doit échouer avec l'erreur attendue.
        creer();
    }

    // verfication de la regle V3 lorsque la liste d'options contient une seule option :
    // doit échouer avec l'erreur PasAssezOptions().
    function test_V3_UneOption_Refuse() public {
        // options contient une seule option, donc la condition _options.length < 2 est
        // vraie dans le constructeur du contrat Vote. Change les paramètres qui seront
        // passé a la fonction creer() pour provoquer l'erreur PasAssezOptions().
        options = ["Oui"];
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.PasAssezOptions.selector` est l'identifiant unique
        // de l'erreur PasAssezOptions() dans le contrat Vote.
        vm.expectRevert(Vote.PasAssezOptions.selector);
        // Appel de la fonction creer() qui doit échouer avec l'erreur attendue.
        creer();
    }

    // ========================= VERIFICATION REGLE V4 ========================= //

    // verification de la regle V4 lorsque la liste de votants est vide : doit échouer
    // avec l'erreur AucunVotant().
    function test_V4_AucunVotant_Refuse() public {
        // votants est vide, donc la condition _votants.length == 0 est vraie dans le
        // constructeur du contrat Vote. Change les paramètres qui seront passé a la
        // fonction creer() pour provoquer l'erreur AucunVotant().
        delete votants;
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.AucunVotant.selector` est l'identifiant unique de
        // l'erreur AucunVotant() dans le contrat Vote.
        vm.expectRevert(Vote.AucunVotant.selector);
        // Appel de la fonction creer() qui doit échouer avec l'erreur attendue.
        creer();
    }

    // verification de la regle V4 lorsque la liste contient un seul votant : doit réussir.
    function test_V4_UnVotant_Accepte() public {
        // votants contient un seul votant, donc la condition _votants.length == 0 est
        // fausse dans le constructeur du contrat Vote. Change les paramètres qui seront
        // passés à la fonction creer() pour vérifier qu'il n'y a pas d'erreur
        // AucunVotant() à la limite de la règle.
        votants = [alice];
        // Appel de la fonction creer() qui doit réussir.
        creer();
    }

    // ========================= VERIFICATION REGLE V5 ========================= //
    // V5 — pas d'adresse en double

    // verification de la regle V5 lorsque la liste de votants contient deux fois la même
    // adresse : doit échouer avec l'erreur VotantEnDouble().
    function test_V5_DoublonAdjacent_Refuse() public {
        // votants contient deux fois la même adresse, donc la condition estVotant[votant]
        // est vraie.
        votants = [alice, alice];
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.VotantEnDouble.selector` est l'identifiant unique de
        // l'erreur VotantEnDouble() dans le contrat Vote. L'adresse en double est
        // passée en paramètre de l'erreur, donc on encode l'appel avec
        // `abi.encodeWithSelector()`.
        //////////////////////////////////////////////////////////////////////////////////////////////
        // Je n'ai pas compris cette partie. Je sais que abi.encodeWithSelector()
        // est utilisé pour encoder l'appel d'une fonction ou d'une erreur avec un
        // sélecteur spécifique et des arguments, mais je ne comprends pas pourquoi c'est nécessaire ici.
        vm.expectRevert(abi.encodeWithSelector(Vote.VotantEnDouble.selector, alice));
        // Appel de la fonction creer() qui doit échouer avec l'erreur attendue.
        creer();
    }

    // En fait c'est abi je ne suis pas sure de voir d'ou ca vient.
    // abi est une bibliothèque Solidity intégrée qui permet de coder et décoder les
    // appels de fonctions et les erreurs.
    // encodeWithSelector() est une fonction de la bibliothèque abi qui prend un sélecteur
    // (identifiant unique d'une fonction ou d'une erreur) et des arguments, et retourne
    // un tableau d'octets (bytes) représentant l'appel encodé. C'est nécessaire ici
    // parce que l'erreur VotantEnDouble() prend un argument (l'adresse du votant en
    // double), et vm.expectRevert() attend un tableau d'octets représentant l'appel
    // encodé de l'erreur avec cet argument.

    // verification de la regle V5 lorsque la liste de votants contient deux fois la même
    // adresse mais pas à la suite : doit échouer avec l'erreur VotantEnDouble().
    function test_V5_DoublonEloigne_Refuse() public {
        // votants contient deux fois la même adresse, donc la condition estVotant[votant]
        // est vraie. La liste contient bob deux fois, mais pas à la suite.
        votants = [alice, bob, carol, bob];
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.VotantEnDouble.selector` est l'identifiant unique de
        // l'erreur VotantEnDouble() dans le contrat Vote. L'adresse en
        // double est passée en paramètre de l'erreur, donc on encode l'appel avec
        // `abi.encodeWithSelector()`.
        //////////////////////////////////////////////////////////////////////////////////////////////
        // Je n'ai pas compris cette partie. Je sais que abi.encodeWithSelector()
        // est utilisé pour encoder l'appel d'une fonction ou d'une erreur avec un
        // sélecteur spécifique et des arguments, mais je ne comprends pas pourquoi c'est nécessaire
        // ici.
        vm.expectRevert(abi.encodeWithSelector(Vote.VotantEnDouble.selector, bob));
        // Appel de la fonction creer() qui doit échouer avec l'erreur attendue.
        creer();
    }
}

// Tests de la fonction voter() (R1 à R4).
contract VoteVoterTest is Test {
    // constantes pour fixer l'heure du bloc à un moment connu, pour les tests.
    uint256 constant MAINTENANT = 1_000_000;
    uint256 constant DEBUT = MAINTENANT + 1 days;
    uint256 constant FIN = DEBUT + 7 days;

    // declaration et importation du contrat Vote à tester.
    Vote vote;

    // Adresses de test pour les votants et un intrus.
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address intrus = makeAddr("intrus");

    // Même événement que dans Vote, redéclaré ici pour pouvoir l'attendre avec vm.expectEmit().
    event AVote(address indexed votant, uint256 option);

    // Avant chaque test : un vote valide (2 options, 3 votants), et l'heure placée
    // au début du vote. Chaque test ne change qu'une chose.
    function setUp() public {
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(MAINTENANT);
        // creation des options et des votants pour le contrat Vote.
        string[] memory options = new string[](2);
        options[0] = "Oui";
        options[1] = "Non";
        address[] memory votants = new address[](3);
        votants[0] = alice;
        votants[1] = bob;
        votants[2] = carol;
        // creation du contrat Vote avec les paramètres valides.
        vote = new Vote(DEBUT, FIN, options, votants);
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(DEBUT);
    }

    // `vm.prank(adresse)` : le prochain appel est fait au nom de cette adresse
    // (c'est elle qui sera `msg.sender` dans le contrat).
    // Fonction interne pour voter en tant qu'un votant donné, pour éviter de
    // répéter le code.
    function voterEnTantQue(address votant, uint256 option) internal {
        // `vm.prank(votant)` : le prochain appel est fait au nom de cette adresse
        vm.prank(votant);
        // Appel de la fonction voter() du contrat Vote, avec l'option choisie
        // et en tant que votant donné. `msg.sender` sera l'adresse du votant.
        vote.voter(option);
    }

    // Vote valide : le compteur de l'option augmente et le votant est marqué.
    function test_VoteValide() public {
        // Voter pour l'option 0 (Oui) en tant qu'alice.
        voterEnTantQue(alice, 0);
        // Vérification que le compteur de l'option 0 est maintenant 1, et que le
        // compteur de l'option 1 est toujours 0.
        assertEq(vote.voix(0), 1);
        assertEq(vote.voix(1), 0);
        // Vérification que alice est maintenant marquée comme ayant voté, et que bob
        // ne l'est pas.
        assertTrue(vote.aVote(alice));
        assertFalse(vote.aVote(bob));
    }

    // Plusieurs votes : chaque option compte ses propres voix.
    function test_PlusieursVotes() public {
        // Voter pour l'option 0 (Oui) en tant qu'alice, pour l'option 1 (Non) en tant que bob,
        // et pour l'option 0 (Oui) en tant que carol.
        voterEnTantQue(alice, 0);
        voterEnTantQue(bob, 1);
        voterEnTantQue(carol, 0);
        // Vérification que le compteur de l'option 0 est maintenant 2, et que le
        // compteur de l'option 1 est maintenant 1.
        assertEq(vote.voix(0), 2);
        assertEq(vote.voix(1), 1);
    }

    // resultats() renvoie tous les compteurs en un seul appel.
    function test_Resultats() public {
        voterEnTantQue(alice, 0);
        voterEnTantQue(bob, 1);
        voterEnTantQue(carol, 0);
        // Copie du tableau renvoyé par le contrat.
        uint256[] memory r = vote.resultats();
        // Un compteur par option, avec les bonnes valeurs.
        assertEq(r.length, 2);
        assertEq(r[0], 2);
        assertEq(r[1], 1);
    }

    // Le vote d'alice pour l'option 1 doit émettre AVote(alice, 1).
    function test_VoteEmetEvenement() public {
        // 1. Le prochain appel doit faire émettre un événement par le contrat `vote`.
        vm.expectEmit(address(vote));
        // 2. Le modèle attendu : émis par le test, Foundry le garde pour comparer.
        emit AVote(alice, 1);
        // 3. L'appel réel : son événement est comparé au modèle.
        voterEnTantQue(alice, 1);
    }

    // ========================= VERIFICATION REGLE R1 ========================= //

    // Une adresse absente de la liste ne peut pas voter.
    function test_R1_Intrus_Refuse() public {
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.PasVotant.selector` est l'identifiant unique de
        // l'erreur PasVotant() dans le contrat Vote.
        vm.expectRevert(Vote.PasVotant.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 0 (Oui) et en tant
        // qu'intrus. `msg.sender` sera l'adresse de l'intrus. L'appel doit échouer avec
        // l'erreur PasVotant().
        voterEnTantQue(intrus, 0);
    }

    // ========================= VERIFICATION REGLE R2 ========================= //

    // Voter deux fois pour la même option est refusé.
    function test_R2_DeuxFoisMemeOption_Refuse() public {
        // Voter pour l'option 0 (Oui) en tant qu'alice.
        voterEnTantQue(alice, 0);
        // Le deuxième vote d'alice pour la même option doit échouer avec l'erreur
        // DejaVote().
        vm.expectRevert(Vote.DejaVote.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 0 (Oui) et en tant
        // qu'alice. `msg.sender` sera l'adresse d'alice. L'appel doit échouer avec
        // l'erreur DejaVote().
        voterEnTantQue(alice, 0);
    }

    // Changer d'avis après avoir voté est aussi refusé.
    function test_R2_DeuxFoisAutreOption_Refuse() public {
        // Voter pour l'option 0 (Oui) en tant qu'alice.
        voterEnTantQue(alice, 0);
        // Le deuxième vote d'alice pour une autre option doit échouer avec l'erreur
        // DejaVote().
        vm.expectRevert(Vote.DejaVote.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 1 (Non) et en tant
        // qu'alice. `msg.sender` sera l'adresse d'alice. L'appel doit échouer avec
        // l'erreur DejaVote().
        voterEnTantQue(alice, 1);
    }

    // ========================= VERIFICATION REGLE R3 ========================= //

    // La dernière option (indice 1 sur 2) est acceptée.
    function test_R3_DerniereOption_Accepte() public {
        // Voter pour l'option 1 (Non) en tant qu'alice.
        voterEnTantQue(alice, 1);
        // Vérification que le compteur de l'option 1 est maintenant 1.
        assertEq(vote.voix(1), 1);
    }

    // L'option juste après la dernière (indice 2 sur 2) n'existe pas.
    function test_R3_OptionJusteApres_Refuse() public {
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.OptionInexistante.selector` est l'identifiant unique de
        // l'erreur OptionInexistante() dans le contrat Vote.
        vm.expectRevert(Vote.OptionInexistante.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 2 (inexistante)
        // et en tant qu'alice. `msg.sender` sera l'adresse d'alice. L'appel doit échouer
        // avec l'erreur OptionInexistante().
        voterEnTantQue(alice, 2);
    }

    // ========================= VERIFICATION REGLE R4 ========================= //

    // Une seconde avant le début : refusé.
    function test_R4_AvantDebut_Refuse() public {
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(DEBUT - 1);
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.VoteNonOuvert.selector` est l'identifiant unique de
        // l'erreur VoteNonOuvert() dans le contrat Vote.
        vm.expectRevert(Vote.VoteNonOuvert.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 0 (Oui) et en tant
        // qu'alice. `msg.sender` sera l'adresse d'alice. L'appel doit échouer avec
        // l'erreur VoteNonOuvert().
        voterEnTantQue(alice, 0);
    }

    // Exactement au début : accepté (borne incluse).
    function test_R4_AuDebut_Accepte() public {
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(DEBUT);
        // Voter pour l'option 0 (Oui) en tant qu'alice.
        voterEnTantQue(alice, 0);
        // Vérification que le compteur de l'option 0 est maintenant 1.
        assertEq(vote.voix(0), 1);
    }

    // Une seconde avant la fin : accepté.
    function test_R4_JusteAvantFin_Accepte() public {
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(FIN - 1);
        // Voter pour l'option 0 (Oui) en tant qu'alice.
        voterEnTantQue(alice, 0);
        // Vérification que le compteur de l'option 0 est maintenant 1.
        assertEq(vote.voix(0), 1);
    }

    // Exactement à la fin : refusé (borne exclue).
    function test_R4_AFin_Refuse() public {
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(FIN);
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.VoteNonOuvert.selector` est l'identifiant unique de
        // l'erreur VoteNonOuvert() dans le contrat Vote.
        vm.expectRevert(Vote.VoteNonOuvert.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 0 (Oui) et en tant
        // qu'alice. `msg.sender` sera l'adresse d'alice. L'appel doit échouer avec
        // l'erreur VoteNonOuvert().
        voterEnTantQue(alice, 0);
    }
}

// Scénario complet : une élection du début à la fin, en un seul test.
// Les tests précédents vérifient chaque règle seule ; ici, on vérifie
// qu'elles fonctionnent ensemble dans le temps.
contract VoteScenarioTest is Test {
    //================== VARIABLES DE STOCKAGE DU CONTRAT DE TEST ================= //
    uint256 constant MAINTENANT = 1_000_000;
    uint256 constant DEBUT = MAINTENANT + 1 days;
    uint256 constant FIN = DEBUT + 7 days;

    // importation du contrat Vote à tester.
    Vote vote;

    // Adresses de test pour les votants et un intrus.
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address dave = makeAddr("dave");
    address eve = makeAddr("eve");
    address intrus = makeAddr("intrus");

    // fonction interne pour voter en tant qu'un votant donné, pour éviter de
    // répéter le code.
    function voterEnTantQue(address votant, uint256 option) internal {
        vm.prank(votant);
        vote.voter(option);
    }

    // Scénario complet : une élection du début à la fin, en un seul test.
    function test_ScenarioComplet() public {
        // 1. Création : 3 options, 5 votants.
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(MAINTENANT);
        // creation des options pour le contrat Vote.
        string[] memory options = new string[](3);
        options[0] = "Rouge";
        options[1] = "Vert";
        options[2] = "Bleu";
        // creation des votants pour le contrat Vote.
        address[] memory votants = new address[](5);
        votants[0] = alice;
        votants[1] = bob;
        votants[2] = carol;
        votants[3] = dave;
        votants[4] = eve;
        // creation du contrat Vote avec les paramètres valides.
        // valeur de retour du constructeur : l'adresse du contrat Vote déployé.
        vote = new Vote(DEBUT, FIN, options, votants);

        // 2. Annonce : le vote n'est pas encore ouvert (R4).
        // vm.expectRevert() indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.VoteNonOuvert.selector` est l'identifiant unique de
        // l'erreur VoteNonOuvert() dans le contrat Vote.
        vm.expectRevert(Vote.VoteNonOuvert.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 0 (Rouge) et en
        // tant qu'alice. `msg.sender` sera l'adresse d'alice. L'appel doit échouer
        // avec l'erreur VoteNonOuvert().
        voterEnTantQue(alice, 0);

        // 3. Vote ouvert : 4 votants votent, eve s'abstient.
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(DEBUT);
        // Voter pour l'option 0 (Rouge) en tant qu'alice, pour l'option 1 (Vert) en tant que bob,
        // pour l'option 0 (Rouge) en tant que carol.
        voterEnTantQue(alice, 0);
        voterEnTantQue(bob, 1);
        voterEnTantQue(carol, 0);
        // Un intrus essaie de voter (R1).
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.PasVotant.selector` est l'identifiant unique de
        // l'erreur PasVotant() dans le contrat Vote.
        vm.expectRevert(Vote.PasVotant.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 2 (Bleu) et en
        // tant qu'intrus. `msg.sender` sera l'adresse de l'intrus. L'appel doit
        // échouer avec l'erreur PasVotant().
        voterEnTantQue(intrus, 2);
        // Le temps avance, le vote est toujours ouvert.
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(FIN - 1);
        // dave vote pour l'option 2 (Bleu).
        voterEnTantQue(dave, 2);

        // 4. Vote fermé : eve arrive trop tard (R4).
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(FIN);
        // `vm.expectRevert()` indique que l'appel suivant doit échouer avec l'erreur
        // donnée. `Vote.VoteNonOuvert.selector` est l'identifiant unique de
        // l'erreur VoteNonOuvert() dans le contrat Vote.
        vm.expectRevert(Vote.VoteNonOuvert.selector);
        // Appel de la fonction voter() du contrat Vote, avec l'option 1 (Vert) et en
        // tant qu'eve. `msg.sender` sera l'adresse d'eve. L'appel doit échouer avec
        // l'erreur VoteNonOuvert().
        voterEnTantQue(eve, 1);

        // 5. Résultats : Rouge 2, Vert 1, Bleu 1.
        // Copie du tableau renvoyé par le contrat.
        uint256[] memory r = vote.resultats();
        // Un compteur par option, avec les bonnes valeurs.
        // rouge = 2 (alice + carol), vert = 1 (bob), bleu = 1 (dave).
        assertEq(r[0], 2);
        assertEq(r[1], 1);
        assertEq(r[2], 1);
        // Total des voix = nombre de votants qui ont voté (4 sur 5).
        assertEq(r[0] + r[1] + r[2], 4);
        // eve n'a pas voté : ses tentatives refusées n'ont rien laissé.
        assertFalse(vote.aVote(eve));
    }
}

// Mesure P4 : combien coûte le déploiement selon le nombre de votants ?
// Lancer avec `forge test --match-contract VoteMesureP4Test -vv` pour voir le tableau.
contract VoteMesureP4Test is Test {
    // ================== VARIABLES DE STOCKAGE DU CONTRAT DE TEST ================= //
    uint256 constant MAINTENANT = 1_000_000;
    uint256 constant DEBUT = MAINTENANT + 1 days;
    uint256 constant FIN = DEBUT + 7 days;

    // fonction interne pour mesurer le coût de déploiement d'un contrat Vote avec `n` votants.
    // `internal` : accessible seulement depuis ce contrat (VoteMesureP4Test) et ses enfants.
    // Retourne le coût en gas du déploiement.
    // Déploie un vote avec `n` votants et renvoie le gas consommé par le déploiement.
    function coutDeploiement(uint256 n) internal returns (uint256) {
        // 2 options de vote : "Oui" et "Non".
        string[] memory options = new string[](2);
        options[0] = "Oui";
        options[1] = "Non";
        // Clés 1, 2, 3... : n adresses différentes et réalistes.
        address[] memory votants = new address[](n);
        // parcours de 0 à n-1 pour remplir le tableau d'adresses des votants avec de
        // vraies adresses.
        for (uint256 i = 0; i < n; i++) {
            // `vm.addr(cle)` : l'adresse qui correspond à une clé privée.
            votants[i] = vm.addr(i + 1);
        }
        // `gasleft()` : le gas restant. La différence avant/après donne le coût.
        uint256 avant = gasleft();
        // Déploiement du contrat Vote avec les paramètres donnés.
        new Vote(DEBUT, FIN, options, votants);
        // calcul du gas consommé par le déploiement : avant - après.
        return avant - gasleft();
    }

    // fonction de test pour mesurer le coût de déploiement selon le nombre de votants.
    function test_P4_CoutSelonNombreDeVotants() public {
        // `vm.warp()` fixe l'heure du bloc à un moment connu, pour les tests.
        vm.warp(MAINTENANT);
        // tailles de test : 1, 10, 100, 300, 500, 650 votants.
        uint256[6] memory tailles = [uint256(1), 10, 100, 300, 500, 650];
        // coût de déploiement pour 1 votant, pour calculer le coût moyen par votant.
        uint256 coutUn = coutDeploiement(1);
        // cout deploiement pour chaque taille de test, affiché avec `console.log()`.
        uint256 cout;
        // boucle sur les tailles de test pour mesurer le coût de déploiement pour chaque taille.
        for (uint256 i = 0; i < tailles.length; i++) {
            // mesure du coût de déploiement pour la taille de test `tailles[i]`.
            cout = coutDeploiement(tailles[i]);
            // affichage du nombre de votants et du coût de déploiement correspondant.
            console.log("votants:", tailles[i], "gas:", cout);
        }
        // Coût moyen d'un votant de plus, entre 1 votant et la dernière taille.
        // Le coût moyen par votant est calculé en soustrayant le coût pour 1 votant
        // du coût pour la dernière taille, puis en divisant par le nombre de votants
        // supplémentaires (tailles[tailles.length - 1] - 1).
        uint256 parVotant = (cout - coutUn) / (tailles[tailles.length - 1] - 1);
        // affichage du coût moyen par votant.
        console.log("gas par votant:", parVotant);
        // Estimation de CONCEPTION.md : environ 45 000.
        assertApproxEqRel(parVotant, 45_000, 0.1e18); // à 10 % près
    }

    // Limite de gas d'un bloc, celle utilisée dans CONCEPTION.md.
    uint256 constant LIMITE_BLOC = 30_000_000;

    // Déploie un vote. `external` pour pouvoir l'appeler avec une limite de gas (voir deploieSousLimite).
    // Ce n'est pas un test : pas de préfixe `test`.
    // En Solidity, les fonctions internes ne peuvent être appelées que depuis le contrat lui-même ou ses contrats dérivés.
    // Elles ne peuvent pas être appelées depuis l'extérieur du contrat, ce qui inclut les appels avec une limite de gas spécifique.
    // En revanche, les fonctions externes peuvent être appelées depuis l'extérieur du contrat, ce qui permet de spécifier une
    // limite de gas pour l'appel. C'est pourquoi la fonction deployer() est déclarée comme external ici.
    function deployer(address[] memory votants) external {
        // 2 options de vote : "Oui" et "Non".
        string[] memory options = new string[](2);
        options[0] = "Oui";
        options[1] = "Non";
        // Déploiement du contrat Vote avec les paramètres donnés.
        new Vote(DEBUT, FIN, options, votants);
    }

    // Essaie de déployer un vote avec `n` votants, sans dépasser `limite` gas.
    // Renvoie true si le déploiement a réussi.
    function deploieSousLimite(uint256 n, uint256 limite) internal returns (bool) {
        // Création d'un tableau d'adresses de `n` votants.
        address[] memory votants = new address[](n);
        // Remplissage du tableau d'adresses des votants avec de vraies adresses.
        for (uint256 i = 0; i < n; i++) {
            votants[i] = vm.addr(i + 1);
        }
        // `{gas: ...}` : l'appel ne reçoit que ce gas. S'il en manque, il échoue (out of gas) et on passe dans `catch`,
        // sans faire échouer le test. `try/catch` : si l'appel échoue, on attrape l'erreur et on renvoie false.
        // `this.deployer` : on appelle la fonction `deployer()` de ce contrat de test, qui déploie un vote.
        // `gas: limite` : on limite le gas de l'appel à la limite de bloc.
        // votants : on passe la liste des votants à la fonction `deployer()`.
        // Si le déploiement réussit, on renvoie true. Si le déploiement échoue (out of gas), on renvoie false.
        try this.deployer{gas: limite}(votants) {
            return true;
        } catch {
            return false;
        }
    }

    // fonction interne pour calculer le nombre maximum de votants qui peut être déployé sans dépasser une limite de gas donnée.
    // Plus précisément, c'est une recherche exponentielle (exponential search) :
    // - la boucle 1 (doublement) trouve une borne haute, qu'on ne connaît pas d'avance ;
    // - la boucle 2 est une dichotomie classique entre `bas` et `haut`.
    // On aurait pu faire seulement la dichotomie avec une borne fixée à la main (ex. `haut = 10_000`),
    // mais ce serait une hypothèse en dur : le doublement s'adapte à n'importe quelle limite (30 M, 60 M...).
    function nbMaxVotants(uint256 limite) internal returns (uint256) {
        // 1. Trouver un intervalle : on double `haut` tant que le déploiement passe.
        //    À la fin : `bas` passe, `haut` échoue.
        uint256 bas = 0;
        uint256 haut = 1;
        // Tant que le déploiement avec `haut` votants passe sous la limite de gas, on double `haut`.
        while (deploieSousLimite(haut, limite)) {
            // On a trouvé un `haut` qui passe, donc on peut mettre `bas` à `haut` et continuer à chercher plus haut.
            bas = haut;
            // On double `haut` pour tester un nombre de votants encore plus grand.
            haut = haut * 2;
        }
        // 2. Recherche binaire : on coupe l'intervalle en deux jusqu'à ce que
        //    `bas` et `haut` se touchent. `bas` est alors le maximum.
        while (haut - bas > 1) {
            uint256 milieu = (bas + haut) / 2;
            if (deploieSousLimite(milieu, limite)) {
                bas = milieu;
            } else {
                haut = milieu;
            }
        }
        return bas;
    }

    // Le nombre maximum de votants est calculé, pas écrit en dur.
    // Il est un peu plus bas que LIMITE_BLOC / ~45 700 : ici, la liste est passée
    // en paramètre d'un appel externe, et sa copie coûte aussi du gas
    // (comme dans une vraie transaction, qui paie les octets envoyés).
    function test_P4_LimiteDeGas() public {
        vm.warp(MAINTENANT);
        uint256 max = nbMaxVotants(LIMITE_BLOC);
        console.log("limite de gas:", LIMITE_BLOC);
        console.log("nombre max de votants:", max);
        // Cohérent avec l'estimation de CONCEPTION.md (~45 000 gas par votant), à 10 % près.
        assertApproxEqRel(max, LIMITE_BLOC / 45_000, 0.1e18);
    }

    // Même mesure, avec la vraie limite d'Ethereum, lue en direct sur le réseau.
    // Optionnel (il faut Internet) : ignoré si la variable RPC_URL n'est pas définie.
    // PowerShell : $env:RPC_URL = "https://ethereum-rpc.publicnode.com"
    //              forge test --match-test test_P4_LimiteReseau -vv
    function test_P4_LimiteReseau() public {
        // `vm.envOr` : lit la variable d'environnement, ou "" si elle n'existe pas.
        string memory url = vm.envOr("RPC_URL", string(""));
        // `vm.skip(true)` : le test est ignoré (affiché [SKIP]), ni réussi ni échoué.
        if (bytes(url).length == 0) vm.skip(true);
        // Fork : une copie locale d'Ethereum au dernier bloc. Rien n'est envoyé au réseau.
        vm.createSelectFork(url);
        // `block.gaslimit` : la limite de gas du bloc, ici celle du vrai réseau.
        uint256 limite = block.gaslimit;
        // Sur le fork, l'heure est la vraie : on revient à MAINTENANT pour que DEBUT soit dans le futur (V2).
        vm.warp(MAINTENANT);
        uint256 max = nbMaxVotants(limite);
        console.log("bloc:", block.number);
        console.log("limite de gas reelle:", limite);
        console.log("nombre max de votants:", max);
    }
}
