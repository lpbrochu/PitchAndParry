export const ALLY_PRESET_GROUPS = [
  {
    group: 'Pirate / Necromancer (Gravy Bones)',
    icon: '🏴‍☠️',
    presets: [
      { id: 'chum', name: 'Chum, Friendly First Mate', power: 4, life: 6, goAgain: false, taunt: false, valueBonus: 1.5, note: 'Toggle Taunt when activated' },
      { id: 'riggermortis', name: 'Riggermortis', power: 6, life: 1, goAgain: false, taunt: false, valueBonus: 1 },
      { id: 'sawbones', name: 'Sawbones, Dock Hand', power: 6, life: 2, goAgain: false, taunt: false, valueBonus: 1.5 },
      { id: 'swabbie', name: 'Swabbie', power: 7, life: 3, goAgain: false, taunt: false, valueBonus: 1 },
      { id: 'barnacle', name: 'Barnacle', power: 4, life: 3, goAgain: false, taunt: false, valueBonus: 0 },
      { id: 'wailer', name: 'Wailer Humperdinck', power: 11, life: 7, goAgain: false, taunt: false, valueBonus: 2.5 },
    ],
  },
  {
    group: 'Draconic Dragons (Dromai)',
    icon: '🐉',
    presets: [
      { id: 'ashwing', name: 'Aether Ashwing', power: 1, life: 1, goAgain: true, taunt: false, valueBonus: 0 },
      { id: 'cromai', name: 'Cromai', power: 3, life: 2, goAgain: true, taunt: false, valueBonus: 2.5 },
      { id: 'kyloria', name: 'Kyloria', power: 4, life: 2, goAgain: true, taunt: false, valueBonus: 1.5 },
      { id: 'azvolai', name: 'Azvolai', power: 3, life: 3, goAgain: true, taunt: false, valueBonus: 1.5 },
      { id: 'miragai', name: 'Miragai', power: 4, life: 5, goAgain: true, taunt: false, valueBonus: 2 },
      { id: 'vynserakai', name: 'Vynserakai', power: 6, life: 2, goAgain: true, taunt: false, valueBonus: 1 },
      { id: 'yendurai', name: 'Yendurai', power: 3, life: 6, goAgain: true, taunt: false, valueBonus: 1 },
    ],
  },
  {
    group: 'Archangels & Other Allies (Prism / Kassai / Shadow)',
    icon: '🪽',
    presets: [
      { id: 'suraya', name: 'Suraya, Archangel of Knowledge', power: 4, life: 4, goAgain: true, taunt: false, valueBonus: 2 },
      { id: 'victoria', name: 'Victoria, Archangel of Triumph', power: 5, life: 5, goAgain: true, taunt: false, valueBonus: 1.5 },
      { id: 'bellona', name: 'Bellona, Archangel of War', power: 4, life: 4, goAgain: true, taunt: false, valueBonus: 1.5 },
      { id: 'sekem', name: 'Sekem, Archangel of Ravages', power: 3, life: 4, goAgain: true, taunt: false, valueBonus: 1.5 },
      { id: 'sellsword', name: 'Cintari Sellsword', power: 2, life: 2, goAgain: true, taunt: false, valueBonus: 0.5 },
      { id: 'blasmophet', name: 'Blasmophet, Soul Harvester', power: 6, life: 6, goAgain: false, taunt: false, valueBonus: 2 },
      { id: 'ursur', name: 'Ursur, the Soul Reaper', power: 6, life: 6, goAgain: true, taunt: false, valueBonus: 2 },
    ],
  },
];

export const ALLY_PRESETS_BY_ID = Object.fromEntries(
  ALLY_PRESET_GROUPS.flatMap((g) => g.presets.map((p) => [p.id, { ...p, icon: g.icon }])),
);
