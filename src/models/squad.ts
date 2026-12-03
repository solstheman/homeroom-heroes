import { Squad, SquadMember, KidDefinition } from "./types";

export class SquadModel implements Squad {
    squadMembers: SquadMember[] = [];
    allCards: string[] = [];

    constructor(kidDefinitions: KidDefinition[]) {
        this.squadMembers = kidDefinitions.map((kid) => ({
            kidId: kid.id,
            name: kid.name,
            deck: [...kid.deck],
            activeCardId: kid.defaultCardId,
        }));

        this.allCards = kidDefinitions.flatMap(kid => kid.deck);
    }
}
