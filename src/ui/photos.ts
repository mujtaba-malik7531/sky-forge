export interface PhotoCredit {
  file: string
  subject: string
  author: string
  license: string
  licenseUrl: string
  source: string
}

/**
 * Aviation photography used across the site, all sourced from Wikimedia Commons.
 * Credit and license links are shown in the footer so attribution travels with
 * the imagery on every screen.
 */
export const PHOTO_CREDITS: PhotoCredit[] = [
  {
    file: '777-clouds.jpg',
    subject: 'Boeing 777 descending through cloud into San Francisco',
    author: 'Bill Abbott',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
    source:
      'https://commons.wikimedia.org/wiki/File:Boeing_777_descending_to_SFO,_lovely_clouds_and_fog_ahead_of_it_(7141404529).jpg',
  },
  {
    file: 'fog-approach.jpg',
    subject: 'JetBlue A321 on approach to Boston in fog at night',
    author: '4300streetcar',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
    source:
      'https://commons.wikimedia.org/wiki/File:JetBlue_A321_N970JB_on_approach_to_Boston_in_fog_at_night_Dec_2024.jpg',
  },
  {
    file: 'a350-dusk.jpg',
    subject: 'Singapore Airlines A350 taxiing after landing at Sydney',
    author: 'Benlisquare',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    source:
      'https://commons.wikimedia.org/wiki/File:Singapore_Airlines_Airbus_A350_(9V-SMI)_taxiing_after_landing_at_SYD.jpg',
  },
  {
    file: 'hero-777-sun.jpg',
    subject: 'Boeing 777 crossing the sun',
    author: 'sebastien lebrigand',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
    source: 'https://commons.wikimedia.org/wiki/File:Boeing_777_sun_(9731787666).jpg',
  },
]
