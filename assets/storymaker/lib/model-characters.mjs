// walk: the walk-happy clip as the player draws it, measured by scripts/measure-storymaker-walk.mjs.
//   stride_px  design px that the ground moves per clip cycle at depth 1 and scale 1 (what keeps a stance sole planted)
//   contacts   the clip phases (0..1) at which the two feet first reach the ground
// A character without `walk` uses the walk cycle's speed x period and the contacts [0, 0.5].
export const MODEL_CHARACTERS = [
  { id: 'hoodie', aliases: ['office-man-1','student-1','nurse-1','schoolboy-1'], tags: ['student','friendly','technology','young','male'], walk: { stride_px: 313, contacts: [0.22, 0.75] } },
  { id: 'professor', aliases: ['senior-man-1','scientist-1','senior-woman-1'], tags: ['teacher','science','learning','senior','male'], walk: { stride_px: 294, contacts: [0.23, 0.77] } },
  { id: 'punk', aliases: ['office-woman-1','it-tech-1','teacher-1','doctor-1','craftswoman-1'], tags: ['woman','technology','creative','presenter'], walk: { stride_px: 342, contacts: [0.05, 0.58] } }
];
export const MODEL_NAMES = {
  'char.hoodie': ['Hoodie','Hoodie','Hoodie','Χούντι','Hoodie','Hoodie','Hoodie','हुडी','Hoodie','フーディー','Hoodie','Hoodie','Hoodie','Hoodie','Hoodie','胡迪'],
  'char.professor': ['Profesor','Professor','Professor','Καθηγητής','Professor','Profesor','Professeur','प्रोफ़ेसर','Professore','教授','Professor','Professor','Profesor','Professor','Professor','教授'],
  'char.punk': ['Punk','Punk','Punk','Πανκ','Punk','Punk','Punk','पंक','Punk','パンク','Punk','Punk','Punk','Punk','Punk','朋克']
};
