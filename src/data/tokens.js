export const DISEASE_TOKENS = {
  bloodrot: {
    id: 'bloodrot',
    name: 'Bloodrot Pox',
    icon: '🩸',
    shortEffect: 'End Phase: Pay 3 or take 2 dmg',
    cardType: 'Generic Token • Aura',
    rarity: 'T',
    art: 'rune_spell',
    img: 'https://storage.googleapis.com/fabmaster/cardfaces/2023-OUT/EN/OUT234.png',
    text: 'At the beginning of your end phase, destroy Bloodrot Pox, then it deals 2 damage to you unless you pay 3 resources.',
    badgeClass: 'bg-rose-950/70 border-rose-500/60 text-rose-200',
    btnClass: 'hover:border-rose-500/70 hover:text-rose-200',
  },
  frailty: {
    id: 'frailty',
    name: 'Frailty',
    icon: '🦴',
    shortEffect: 'Arsenal & Weapon attacks -1⚔️',
    cardType: 'Generic Token • Aura',
    rarity: 'T',
    art: 'spectral_aura',
    img: 'https://storage.googleapis.com/fabmaster/cardfaces/2023-OUT/EN/OUT235.png',
    text: 'Your attack action cards played from arsenal and weapon attacks have -1 Power. At the beginning of your end phase, destroy Frailty.',
    badgeClass: 'bg-amber-950/70 border-amber-500/60 text-amber-200',
    btnClass: 'hover:border-amber-500/70 hover:text-amber-200',
  },
  inertia: {
    id: 'inertia',
    name: 'Inertia',
    icon: '🌀',
    shortEffect: 'End Phase: Bottom hand & arsenal',
    cardType: 'Generic Token • Aura',
    rarity: 'T',
    art: 'arcane_ice',
    img: 'https://storage.googleapis.com/fabmaster/cardfaces/2023-OUT/EN/OUT236.png',
    text: 'At the beginning of your end phase, destroy Inertia, then put all cards from your hand and arsenal on the bottom of your deck.',
    badgeClass: 'bg-violet-950/70 border-violet-500/60 text-violet-200',
    btnClass: 'hover:border-violet-500/70 hover:text-violet-200',
  },
};

export const DISEASE_TOKEN_ORDER = ['bloodrot', 'frailty', 'inertia'];

export const RUNECHANT_TOKEN = {
  id: 'runechant',
  name: 'Runechant',
  icon: '✨',
  shortEffect: 'Next attack: Deal 1 Arcane Damage each',
  cardType: 'Runeblade Token • Aura',
  rarity: 'T',
  art: 'rune_spell',
  img: 'https://storage.googleapis.com/fabmaster/media/images/1HP300.width-450.png',
  text: 'When you play an attack action card or attack with a weapon, destroy Runechant and deal 1 arcane damage to target opposing hero.',
};

export const FROSTBITE_TOKEN = {
  id: 'frostbite',
  name: 'Frostbite',
  icon: '❄️',
  shortEffect: 'Next card or activated ability costs +1 resource',
  cardType: 'Ice Token • Aura',
  rarity: 'T',
  art: 'arcane_ice',
  img: 'https://storage.googleapis.com/fabmaster/cardfaces/2022-UPR/UPR150.png',
  text: 'Cards and activated abilities you control cost {r}1 more to play or activate. When you play a card or activate an ability, destroy Frostbite. At the beginning of your end phase, destroy Frostbite.',
};

export const SPECTRAL_SHIELD_TOKEN = {
  id: 'spectral_shield',
  name: 'Spectral Shield',
  icon: '🛡️',
  shortEffect: 'Ward 1 (Destroy to prevent 1 damage)',
  cardType: 'Illusionist Token • Aura',
  rarity: 'T',
  art: 'spectral_aura',
  img: 'https://storage.googleapis.com/fabmaster/cardfaces/2024-MST/EN/MST158.png',
  text: 'Ward 1 (If your hero would be dealt damage, destroy this to prevent 1 of that damage.)',
};

export const EMBODIMENT_OF_EARTH_TOKEN = {
  id: 'embodiment_of_earth',
  name: 'Embodiment of Earth',
  icon: '🌿',
  shortEffect: 'Non-attack actions & Earth blocks +1🛡️',
  cardType: 'Earth Token • Aura',
  rarity: 'T',
  art: 'rune_spell',
  img: 'https://storage.googleapis.com/fabmaster/cardfaces/2024-ROS/EN/ROS025.png',
  text: 'Non-attack action cards you control have +1 Defense while defending. At the beginning of your action phase, destroy Embodiment of Earth.',
};

export const EMBODIMENT_OF_LIGHTNING_TOKEN = {
  id: 'embodiment_of_lightning',
  name: 'Embodiment of Lightning',
  icon: '⚡',
  shortEffect: 'Next Lightning attack gains Go Again',
  cardType: 'Lightning Token • Aura',
  rarity: 'T',
  art: 'rune_spell',
  img: 'https://storage.googleapis.com/fabmaster/cardfaces/2024-ROS/EN/ROS026.png',
  text: 'The next Lightning attack action card you play this turn gains go again. At the beginning of your end phase, destroy Embodiment of Lightning.',
};

export const LIGHTNING_FLOW_TOKEN = {
  id: 'lightning_flow',
  name: 'Lightning Flow',
  icon: '⚡',
  shortEffect: 'Elemental Aura token',
  cardType: 'Elemental Token • Aura',
  rarity: 'T',
  art: 'rune_spell',
  text: 'Elemental Token — Aura.',
};

export const MARKED_TOKEN = {
  id: 'marked',
  name: 'Marked',
  icon: '🎯',
  shortEffect: 'Clears when hit by an opponent source',
  cardType: 'Condition • Hero State',
  rarity: 'T',
  art: 'slash_red',
  text: 'A hero remains marked until they are hit by a source controlled by an opponent (CR 9.3.2b). If a marked hero would become marked again by an on-hit effect, they remain marked.',
  badgeClass: 'bg-red-950/75 border-red-500/60 text-red-100',
};

export const SILVER_TOKEN = {
  id: 'silver',
  name: 'Silver',
  icon: '🪙',
  shortEffect: 'Contract reward token',
  cardType: 'Generic Token • Item',
  rarity: 'T',
  art: 'armor_gear',
  img: 'https://storage.googleapis.com/fabmaster/cardfaces/2022-DYN/EN/DYN245.png',
  text: 'Created when an Assassin completes a Contract. Can be spent on Assassin equipment and effects that require Silver.',
};

export const SOUL_SHACKLE_TOKEN = {
  id: 'soul_shackle',
  name: 'Soul Shackle',
  icon: '⛓️',
  shortEffect: 'Start of turn: Banish top card of deck',
  cardType: 'Shadow Token • Aura',
  rarity: 'T',
  art: 'rune_spell',
  img: 'https://storage.googleapis.com/fabmaster/media/images/MON186.width-450.png',
  text: 'At the beginning of your action phase, banish the top card of your deck. Shadow cards with Blood Debt may be played from your banished zone.',
};
