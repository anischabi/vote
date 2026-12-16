// Petites fonctions d'affichage, sans dépendance (testées par les tests Node).

// 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 -> 0x7099…79C8
export function court(adresse: string): string {
    return `${adresse.slice(0, 6)}…${adresse.slice(-4)}`;
}

// Secondes Unix -> date lisible.
export function date(secondes: bigint | number): string {
    return new Date(Number(secondes) * 1000).toLocaleString("fr-CA");
}

// Secondes Unix -> date courte, sans les secondes (ex. « 18 nov. 2026, 06 h 06 »).
export function dateCourte(secondes: bigint | number): string {
    return new Date(Number(secondes) * 1000).toLocaleString("fr-CA", { dateStyle: "medium", timeStyle: "short" });
}

// Nombre de minutes restantes, arrondi vers le haut, jamais négatif.
export function minutes(secondes: bigint | number): number {
    return Math.max(0, Math.ceil(Number(secondes) / 60));
}

// Secondes Unix -> valeur d'un champ <input type="datetime-local"> (heure locale).
export function versChamp(secondes: bigint | number): string {
    const d = new Date(Number(secondes) * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

// Valeur d'un champ datetime-local -> secondes Unix.
export function depuisChamp(valeur: string): bigint {
    return BigInt(Math.floor(new Date(valeur).getTime() / 1000));
}

// Secondes Unix -> heure seule (ex. « 15 h 40 »).
export function heure(secondes: bigint | number): string {
    return new Date(Number(secondes) * 1000).toLocaleTimeString("fr-CA", { timeStyle: "short" });
}

// Secondes Unix -> jour seul (ex. « 30 nov. 2026 »).
export function jour(secondes: bigint | number): string {
    return new Date(Number(secondes) * 1000).toLocaleDateString("fr-CA", { dateStyle: "medium" });
}

// Secondes Unix -> l'heure seule si c'est aujourd'hui (« 18 h 15 »), sinon la date courte.
export function quand(secondes: bigint | number): string {
    return jour(secondes) === jour(Date.now() / 1000) ? heure(secondes) : dateCourte(secondes);
}
