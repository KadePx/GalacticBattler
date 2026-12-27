// The lands to choose from; the page opens with the first. Each is a file in public/groundwork/lands, made by `npm run gw:bake`.
import type { Place } from './view';

export interface Sight { label: string; /** Not there yet in 1800: whoever goes there goes to 1890 as well. */ late?: boolean; /** Which town to stand at; x and y then count from its middle. */ town?: number; at: Partial<Place>; /** The same on a tall screen, where another view shows it better. */ tall?: Partial<Place> }
export interface Land { n: number; name: string; /** By the order of the towns in the file. */ towns: string[]; /** How the whole land shows best on a wide and on a tall screen. */ home?: Partial<Place>; tall?: Partial<Place>; sights: Sight[] }

/** The village each land is played from. */
export const HOME: Record<number, number> = { 10: 3, 36: 2, 40: 3 };

export const LANDS: Land[] = [
  { n: 36, name: 'Kettlemere', // a ring of land round an inner sea
    towns: ['Strandgate', 'Mereside', 'Westerby', 'Bellhaven', 'Otterbank', 'Daybreak', 'Whinmouth', 'Parrot Quay', 'Fernhope', 'Ambermouth', 'Thornwick', 'Barleymoor', 'Winterhythe', 'Kilnford'],
    sights: [
      { label: 'Harbour', town: 0, at: { x: -6.9, y: -9.1, k: 0.82, tilt: 0.42, turn: -2.45 }, tall: { x: -5.9, y: -9.1, k: 0.785, tilt: 0.3, turn: -2.4 } }, { label: 'Farmland', town: 11, at: { x: -6.9, y: -8.9, k: 0.84, tilt: 0.1, turn: -0.7 }, tall: { x: -7, y: -9.9, k: 0.8, tilt: 0.08, turn: 0.4 } }, { label: 'Long viaduct', late: true, at: { x: 640, y: 590, k: 0.62, tilt: 0.3, turn: 0.6 } },
      { label: 'Mountains', at: { x: 930, y: 185, k: 0.5, tilt: 0.34, turn: 1.9 }, tall: { x: 930, y: 185, k: 0.55, tilt: 0.4, turn: 1.6 } }, { label: 'Jungle coast', town: 7, at: { x: 3.1, y: 1.2, k: 0.83, tilt: 0.4, turn: 0.5 }, tall: { x: 3.1, y: 2.2, k: 0.78, tilt: 0.36 } }, { label: 'Dry coast', town: 9, at: { x: 0.4, y: 2.7, k: 0.8, tilt: 0.42, turn: 1.3 }, tall: { x: 1.4, y: 2.7, k: 0.75, tilt: 0.36 } },
    ] },
  { n: 10, name: 'Harrowmark', // one broad land with everything on it
    towns: ['Harrow', 'Saltmere', 'Tern Point', 'Ashcombe', 'Low Ferry', 'Dunmore', 'Kestrel Bay', 'Millbrook', 'Larkfield', 'Oxley', 'Coldharbour', 'Sunder', 'Brightwater', 'Palm Reach'],
    sights: [
      { label: 'Harbour', town: 3, at: { x: -7.2, y: 4, k: 0.84, tilt: 0.42, turn: -0.75 }, tall: { x: -8.2, y: 3, k: 0.8, tilt: 0.4, turn: -0.9 } }, { label: 'Farmland', town: 5, at: { x: 5, y: -4.4, k: 0.84, tilt: 0.1, turn: 1.6 }, tall: { x: 5, y: -4.4, k: 0.8, tilt: 0.1, turn: 1.6 } }, { label: 'North coast', town: 10, at: { x: 4.3, y: -2.6, k: 0.83, tilt: 0.42, turn: 0.2 }, tall: { x: 5.3, y: -2.6, k: 0.78, tilt: 0.36, turn: -0.1 } },
      { label: 'Mountains', at: { x: 590, y: 178, k: 0.4, tilt: 0.34, turn: 0.5 }, tall: { x: 590, y: 178, k: 0.55, tilt: 0.5, turn: 1.4 } }, { label: 'Jungle coast', town: 9, at: { x: -1.6, y: 3.6, k: 0.83, tilt: 0.42, turn: -0.34 }, tall: { k: 0.77, tilt: 0.36 } }, { label: 'Dry south', town: 1, at: { x: -1.1, y: 2.1, k: 0.78, tilt: 0.42, turn: 0.5 }, tall: { x: -2.1, y: 2.1, k: 0.74, tilt: 0.36 } },
    ] },
  { n: 40, name: 'The Narrows', // three lands with straits between them
    towns: ['Sistergate', 'Gullwick', 'Midsound', 'Norcliff', 'Crossways', 'Longspan', 'Tollbridge', 'Greenwater', 'Saltpan', 'Rimeford', 'Lakesend', 'Southsound', 'Cold Ness', 'Lantern Bay'],
    sights: [
      { label: 'Harbour', town: 5, at: { x: 5.4, y: 9.8, k: 0.82, tilt: 0.46, turn: 0.4 }, tall: { x: 7.4, y: 9.8, k: 0.77, tilt: 0.4, turn: 0.3 } }, { label: 'Farmland', town: 10, at: { x: 8.4, y: -6.8, k: 0.84, tilt: 0.1, turn: 1.5 }, tall: { x: 7, y: -7.6, k: 0.8, tilt: 0.1, turn: 1.5 } }, { label: 'Straits', at: { x: 600, y: 440, k: 0.42, tilt: 0.32, turn: 0.05 } },
      { label: 'Mountains', at: { x: 440, y: 175, k: 0.48, tilt: 0.36, turn: -0.9 }, tall: { x: 440, y: 175, k: 0.55, tilt: 0.5, turn: -0.4 } }, { label: 'Jungle coast', town: 11, at: { x: -1.6, y: 8.5, k: 0.83, tilt: 0.42, turn: 0.6 }, tall: { x: 0.4, y: 7.5, k: 0.77, tilt: 0.36 } }, { label: 'Dry plain', town: 4, at: { x: 1.5, y: 3.2, k: 0.8, tilt: 0.42, turn: 1.4 }, tall: { x: 1.5, y: 3.2, k: 0.76, tilt: 0.36 } },
    ] },
];
