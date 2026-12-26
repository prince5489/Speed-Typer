const words = ('river cloud bright house dream open small clear spring way light under blue sky ' +
  'morning air book page world walk across quiet field take find place back around each ' +
  'sound wind water make little long warm time write begin still one new after over through ' +
  'night star tree green road move every day friend rest deep home free never first follow ' +
  'watch build hope next summer leaves slow again keep city near sun soft window gold sea ' +
  'story another garden think where only music early when away bring quick jump fox zebra').split(' ')

const mediumWords = ('adventure distant waterfall mountain peaceful curious journey horizon ' +
  'morning sunlight discover bicycle together library whisper beautiful quietly forest ' +
  'remember friendly autumn tomorrow explore laughter crystal sunshine perfect adventure ' +
  'balance mystery brilliant practice rhythm careful station freedom patience keyboard').split(' ')
const sentences = [
  'At 7:45 AM, Maya packed 3 notebooks, a pen, and $12.50 for lunch.',
  'Can you reach 95% accuracy in 60 seconds? Try again!',
  'The 8-mile hike took 2 hours (including a short break).',
  'On Friday, 24 students signed up for the "Code & Design" workshop.',
  'Our team won 4-2! Who scored the final goal?',
  'Flight #307 leaves at 9:15, so please arrive early.',
  "It's 18 degrees outside, but the forecast says 25 by noon.",
  'Send the revised plan to alex@example.com before 5 PM.',
  'The recipe calls for 1/2 cup of sugar, 2 eggs, and a pinch of salt.',
  'Next stop: platform 6. Please keep your ticket handy!'
]

function makeBatch(difficulty) {
  const pool = difficulty === 'Hard' ? sentences : difficulty === 'Medium' ? mediumWords : words
  const batch = []
  let last
  while (batch.length < 60) {
    const pick = pool[Math.floor(Math.random()*pool.length)]
    if (pick === last) continue
    last = pick
    if (difficulty === 'Medium' && batch.length % 5 === 0) {
      batch.push(pick[0].toUpperCase() + pick.slice(1))
    } else {
      batch.push(...pick.split(' '))
    }
  }
  return batch
}
if (typeof module !== 'undefined') module.exports = makeBatch
