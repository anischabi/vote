<!-- Accueil : organiser un vote, voter, et le déroulement en 3 temps. -->
<template>
    <section class="une">
        <p class="surtitre">Scrutin sur la blockchain</p>
        <h1>Vote anonyme</h1>
        <p class="chapeau">On voit le résultat, mais pas qui a voté quoi.</p>
        <div class="filets"></div>
    </section>

    <div class="grille-deux">
        <RouterLink class="carte orange" to="/organiser">
            <div class="tete-fiche">
                <h2>Organiser un vote →</h2>
                <span class="surtitre">Organisateur</span>
            </div>
            <p>Choisir les dates, les options et la liste des votants, puis créer le vote. Les inscriptions et les votes sont payés par un dépôt de l'organisation.</p>
        </RouterLink>

        <RouterLink class="carte sarcelle" to="/voter">
            <div class="tete-fiche">
                <h2>Voter →</h2>
                <span class="surtitre">Votant</span>
            </div>
            <p>Choisir un vote en cours, puis se connecter avec son portefeuille. La page dit si l'adresse est autorisée.</p>
        </RouterLink>
    </div>

    <section class="carte">
        <div class="tete-fiche">
            <h2>Comment ça marche</h2>
            <span class="surtitre">3 temps</span>
        </div>
        <ol class="etapes-accueil">
            <li>
                <span class="chiffre sarcelle">I</span>
                <b>Inscription, publique</b>
                <p>Chaque votant autorisé s'inscrit avec son portefeuille (ex. MetaMask), en signant seulement. Tout le monde voit qui s'est inscrit.</p>
            </li>
            <li>
                <span class="chiffre orange">II</span>
                <b>Vote, anonyme</b>
                <p>
                    Le navigateur fabrique une preuve. Elle dit que le votant est inscrit, sans dire lequel. Le vote part d'un compte de vote neuf, payé
                    par l'organisation.
                </p>
            </li>
            <li>
                <span class="chiffre prune">III</span>
                <b>Résultats, publics</b>
                <p>Tout le monde peut lire le décompte. Aucune adresse n'est liée à un vote.</p>
            </li>
        </ol>
    </section>
</template>
