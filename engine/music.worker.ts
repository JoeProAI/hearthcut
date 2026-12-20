import { accent } from "./direction";
import { compose, scoreWave } from "./score";
self.onmessage = ({ data }) => {
  const score = accent(compose(data.style, data.seconds, data.bpm, data.seed), data.drop || 0);
  const bytes = scoreWave(score);
  self.postMessage({ score, bytes }, { transfer: [score.left.buffer, score.right.buffer, bytes] });
};
