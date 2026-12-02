/** Room-wide scenery, independent of furniture footprints and collision. */
export const EXTERIORS = [
  { id: 'snow-pines', collectionId: 'warm-christmas', name: '靜謐雪松林', tags: ['聖誕', '冬季', '森林', '雪地'], sky: '#b4cfe0' },
  { id: 'christmas-town', collectionId: 'warm-christmas', name: '聖誕小鎮', tags: ['聖誕', '冬季', '小屋', '街景'], sky: '#bdccdf' },
  { id: 'aurora-night', collectionId: 'warm-christmas', name: '極光雪夜', tags: ['聖誕', '冬季', '極光', '夜空'], sky: '#253c63' },
] as const;
export type ExteriorDefinition = typeof EXTERIORS[number];
export const exteriorById = (id?: string) => EXTERIORS.find((e) => e.id === id);
