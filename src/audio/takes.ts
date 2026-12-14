/**
 * Recorded sounds, several takes of each so that repeats differ. Cut and mixed from "40 CC0 water / splash / slime SFX"
 * by rubberduck (CC0): https://opengameart.org/content/40-cc0-water-splash-slime-sfx
 */
import paddle1 from "./samples/paddle_1.wav?url";
import paddle2 from "./samples/paddle_2.wav?url";
import paddle3 from "./samples/paddle_3.wav?url";
import sludge1 from "./samples/sludge_1.wav?url";
import splash1 from "./samples/splash_1.wav?url";
import splash2 from "./samples/splash_2.wav?url";
import splash3 from "./samples/splash_3.wav?url";
import squish1 from "./samples/squish_1.wav?url";
import squish2 from "./samples/squish_2.wav?url";

export const TAKES = {
  splash: [splash1, splash2, splash3],
  paddle: [paddle1, paddle2, paddle3],
  squish: [squish1, squish2],
  sludgeDeath: [sludge1],
};
export type Take = keyof typeof TAKES;
