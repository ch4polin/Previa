// Listas dos usuários (cadastro). Mesma estrutura de names-system.ts, mas nenhum nome é compartilhado entre os dois.
import type { NamePool } from "./name-gen";

export const USER_POOL: NamePool = {
  first: {
    f: ["Mariana", "Bianca", "Rafaela", "Lorena", "Paola", "Melissa", "Sabrina", "Valentina", "Manuela", "Giovana", "Laura", "Livia", "Helena", "Luiza", "Clara", "Marina", "Alessandra", "Barbara", "Debora", "Eduarda", "Flavia", "Ingrid", "Karina", "Monique", "Roberta", "Tamires", "Vitoria", "Leila", "Elaine", "Sandra"],
    m: ["Thiago", "Pedro", "Andre", "Vitor", "Murilo", "Igor", "Renan", "Otavio", "Danilo", "Enzo", "Nicolas", "Kaue", "Dante", "Gabriel", "Rafael", "Guilherme", "Arthur", "Davi", "Miguel", "Heitor", "Bernardo", "Lorenzo", "Joaquim", "Jonas", "Raul", "Wagner", "Alan", "Breno", "Cesar", "Elias"],
  },
  nick: {
    f: ["bia", "mel", "manu", "isa", "julinha", "duda", "mari", "gabi", "carolzinha", "belinha", "nina", "kah"],
    m: ["thiaguin", "pedrao", "vitao", "murilao", "renanzin", "dantinho", "kaka", "gabriu", "rafa", "gui", "davizin", "migs", "hei", "bernardinho", "enzinho"],
  },
  mood: {
    f: ["gatinha", "diva", "brava", "solta", "princesa", "charmosa", "serena", "alegre"],
    m: ["gato", "boss", "bravo", "solto", "fiel", "sossegado", "nobre", "esperto"],
  },
  surname: ["santos", "oliveira", "ferreira", "rodrigues", "alves", "gomes", "martins", "araujo", "carvalho", "lopes", "dias", "barros", "monteiro", "azevedo", "fontes", "macedo", "nogueira", "peixoto", "vieira", "xavier", "tavares", "brito", "esteves", "guedes", "machado", "mota", "pires", "reis", "siqueira", "vasconcelos"],
  alias: ["fenix", "cereja", "pimenta", "trovao", "corsario", "lobo", "vento", "estrela"],
  prefix: ["oi", "so", "eita"],
};
