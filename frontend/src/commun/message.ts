// Le message de la page (info, succès, erreur), partagé entre la page et ses composants.
// La page appelle fournirMessage() ; ses composants appellent utiliserMessage().
import { inject, provide, reactive, type InjectionKey } from "vue";

export type GenreMessage = "info" | "succes" | "erreur" | "avertissement";

// Lien affiché sous le texte : `vers` est une adresse dans l'application (ex. /vote/0x…).
export interface LienMessage {
    texte: string;
    vers: string;
}

export interface EtatMessage {
    texte: string;
    genre: GenreMessage;
    lien: LienMessage | null;
}

export interface ApiMessage {
    etat: EtatMessage;
    afficher(texte: string, genre?: GenreMessage, lien?: LienMessage | null): void;
    effacer(): void;
}

const CLE: InjectionKey<ApiMessage> = Symbol("message");

export function fournirMessage(): ApiMessage {
    const etat = reactive<EtatMessage>({ texte: "", genre: "info", lien: null });
    const api: ApiMessage = {
        etat,
        afficher(texte, genre = "info", lien = null) {
            Object.assign(etat, { texte, genre, lien });
        },
        effacer() {
            Object.assign(etat, { texte: "", genre: "info", lien: null });
        }
    };
    provide(CLE, api);
    return api;
}

export function utiliserMessage(): ApiMessage {
    const api = inject(CLE);
    if (!api) throw new Error("utiliserMessage() : la page doit d'abord appeler fournirMessage().");
    return api;
}
