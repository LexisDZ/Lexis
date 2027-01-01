// The curve shown in the film: words a simulated learner can recall over 120 days, with and without extra practice of often-missed words.
import { writeFileSync } from 'node:fs';
import { average } from '../../web/scripts/simulate-learning.mjs';
const days = [0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120], of = (extra) => days.map((d) => d ? Number(average({ days: d, minutes: 20, extra }, 24).form.toFixed(1)) : 0);
const data = { days, plain: of(0), extra: of(5) }; writeFileSync(process.argv[2], JSON.stringify(data)); console.log(JSON.stringify(data));
