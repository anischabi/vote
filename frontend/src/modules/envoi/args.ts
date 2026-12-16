// Module « envoi » : la preuve de Semaphore -> l'argument de voter() (struct SemaphoreProof, en bigint).
// Sans dépendance : testé par les tests Node.

type Nombre = string | number | bigint;

// Ce qu'il faut d'une preuve Semaphore (SemaphoreProof de @semaphore-protocol/core convient).
export interface Preuve {
    merkleTreeDepth: Nombre;
    merkleTreeRoot: Nombre;
    nullifier: Nombre;
    message: Nombre;
    scope: Nombre;
    points: readonly Nombre[];
}

export interface PreuveContrat {
    merkleTreeDepth: bigint;
    merkleTreeRoot: bigint;
    nullifier: bigint;
    message: bigint;
    scope: bigint;
    points: bigint[];
}

export function argsVoter(preuve: Preuve): [PreuveContrat] {
    return [
        {
            merkleTreeDepth: BigInt(preuve.merkleTreeDepth),
            merkleTreeRoot: BigInt(preuve.merkleTreeRoot),
            nullifier: BigInt(preuve.nullifier),
            message: BigInt(preuve.message),
            scope: BigInt(preuve.scope),
            points: preuve.points.map((p) => BigInt(p))
        }
    ];
}
