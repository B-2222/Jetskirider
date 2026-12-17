// Names. Every craft, paint and part in the game has a made-up or everyday
// name, the same ones on the web and on CrazyGames. The real names are only
// here, so that both builds can check that none of them come back.

// the maker on the hulls, the life jackets and the ski chip
export const MAKER = 'KICKTIDE';

// What must not be left anywhere a player could read it (tools/build-web.mjs
// and tools/build-crazygames.mjs stop if they find any of it). Saves keep
// craft by id ('rxp', 'cigarette'...): those never change and are never shown.
export const BRANDS = /SEA-DOO|Sea-Doo|Rotax|RXP-X|RXT-X|SPARK (?:TRIXX|2UP)|Spark Trixx|Trixx|TRIXX|GTI SE|GTX LIMITED|GTR 230|EXPLORER PRO|WAKE PRO|Cigarette|CIGARETTE|MIDNIGHT EXPRESS|Midnight Express|Fountain\b|Freeman|Pirelli|\bP50 |\biBR\b|\bVTS\b|\d ACE\b|Manta Green|Gulfstream|Millenium|LAND CRUISER|Land Cruiser|PATROL GQ|Patrol GQ|TD42|TOP FUEL|Top Fuel|TROPHY TRUCK|Trophy [Tt]ruck|trophy truck|DINGO 250|CAT 37|1500 APEX|80[- ]series/;
