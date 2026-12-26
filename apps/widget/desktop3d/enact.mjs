// 桌面上的她照真人的表演动。takes.mjs 里是一段段数据，怎么读见 curves.mjs。
import { reader } from './curves.mjs'
import { takes } from './takes.mjs'

export const { length, raises, enact, lids } = reader(takes)
