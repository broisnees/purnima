// Regenerate after changing Purnima's bundled BS month lengths.
import { bsMonthLength, bsMaxYear, bsToDay } from '../src/lib/bs'
let digits = ''
for (let y = 1970; y <= bsMaxYear(); y++) {
  for (let m = 1; m <= 12; m++) digits += String(bsMonthLength(y, m) - 29)
}
const data = [bsToDay(1970, 1, 1), digits].join('\n')
for (const folder of ['ios/PurnimaWidget', 'android/app/src/main/res/raw']) {
  await Bun.write(folder + '/months.txt', data)
}
