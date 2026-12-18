import themedark from '../../theme';
import type { Drum } from '../../../chart-parser/kit';

export const VIEWBOX_PAD_TOP = 72;

export const VIEWBOX_PAD_BOTTOM = 28;

export const DRUM_COLOR: Record<Drum, string> = {
  kick: themedark.color.orange,
  snare: themedark.color.red,
  hihat: themedark.color.yellow,
  tom1: themedark.color.yellow,
  ride: themedark.color.blue,
  tom2: themedark.color.blue,
  crash: themedark.color.green,
  tom3: themedark.color.green,
};
