export type WeatherId = 'clear' | 'partly' | 'overcast' | 'rain' | 'storm' | 'fog'

export interface WeatherPreset {
  id: WeatherId
  name: string
  label: string
  description: string
  cloudCover: number
  cloudDensity: number
  cloudBase: number
  cloudTop: number
  fogDensity: number
  fogNear: number
  visibility: number
  windSpeed: number
  windGust: number
  turbulence: number
  rain: number
  lightning: number
  sunIntensity: number
  ambient: number
  metar: string
  ceiling: string
}

export const WEATHER: WeatherPreset[] = [
  {
    id: 'clear',
    name: 'Clear',
    label: 'CAVOK',
    description: 'Unlimited visibility, calm air. The postcard day.',
    cloudCover: 0.06,
    cloudDensity: 0.35,
    cloudBase: 2400,
    cloudTop: 3400,
    fogDensity: 0.000055,
    fogNear: 8000,
    visibility: 40,
    windSpeed: 3,
    windGust: 1,
    turbulence: 0.05,
    rain: 0,
    lightning: 0,
    sunIntensity: 3.1,
    ambient: 0.55,
    metar: 'CAVOK 24/12 Q1018',
    ceiling: 'No cloud below 5,000 ft',
  },
  {
    id: 'partly',
    name: 'Partly Cloudy',
    label: 'FEW / SCT',
    description: 'Scattered cumulus with good visibility and light breeze.',
    cloudCover: 0.42,
    cloudDensity: 0.62,
    cloudBase: 1500,
    cloudTop: 3000,
    fogDensity: 0.000075,
    fogNear: 6500,
    visibility: 25,
    windSpeed: 6,
    windGust: 3,
    turbulence: 0.16,
    rain: 0,
    lightning: 0,
    sunIntensity: 2.7,
    ambient: 0.6,
    metar: 'SCT030 22/13 Q1016',
    ceiling: 'Scattered at 3,000 ft',
  },
  {
    id: 'overcast',
    name: 'Overcast',
    label: 'OVC',
    description: 'A solid grey deck. Flat light and a soft horizon.',
    cloudCover: 0.94,
    cloudDensity: 0.9,
    cloudBase: 700,
    cloudTop: 2600,
    fogDensity: 0.00012,
    fogNear: 4200,
    visibility: 14,
    windSpeed: 8,
    windGust: 4,
    turbulence: 0.25,
    rain: 0,
    lightning: 0,
    sunIntensity: 1.1,
    ambient: 0.7,
    metar: 'OVC008 16/11 Q1012',
    ceiling: 'Overcast at 800 ft',
  },
  {
    id: 'rain',
    name: 'Rain',
    label: 'RA / BKN',
    description: 'Steady rain, wet runway and reduced visibility.',
    cloudCover: 0.88,
    cloudDensity: 0.96,
    cloudBase: 520,
    cloudTop: 2400,
    fogDensity: 0.00022,
    fogNear: 2600,
    visibility: 7,
    windSpeed: 10,
    windGust: 6,
    turbulence: 0.38,
    rain: 0.6,
    lightning: 0,
    sunIntensity: 0.7,
    ambient: 0.62,
    metar: 'RA BKN006 14/12 Q1009',
    ceiling: 'Broken at 600 ft',
  },
  {
    id: 'storm',
    name: 'Thunderstorm',
    label: 'TS / CB',
    description: 'Embedded cumulonimbus, severe turbulence and lightning.',
    cloudCover: 1,
    cloudDensity: 1,
    cloudBase: 380,
    cloudTop: 5200,
    fogDensity: 0.00032,
    fogNear: 1800,
    visibility: 4,
    windSpeed: 17,
    windGust: 12,
    turbulence: 0.85,
    rain: 1,
    lightning: 1,
    sunIntensity: 0.4,
    ambient: 0.45,
    metar: 'TSRA BKN004CB 13/12 Q1004',
    ceiling: 'Cumulonimbus at 400 ft',
  },
  {
    id: 'fog',
    name: 'Fog',
    label: 'FG',
    description: 'Dense radiation fog. Instruments only, minimum visibility.',
    cloudCover: 0.55,
    cloudDensity: 0.4,
    cloudBase: 120,
    cloudTop: 500,
    fogDensity: 0.0011,
    fogNear: 320,
    visibility: 1.2,
    windSpeed: 2,
    windGust: 1,
    turbulence: 0.04,
    rain: 0,
    lightning: 0,
    sunIntensity: 0.9,
    ambient: 0.75,
    metar: 'FG VV002 11/11 Q1020',
    ceiling: 'Vertical visibility 200 ft',
  },
]

export const getWeather = (id: WeatherId): WeatherPreset =>
  WEATHER.find((w) => w.id === id) ?? WEATHER[0]

export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night'

export const TIME_PRESETS: { id: TimeOfDay; name: string; hour: number; description: string }[] = [
  { id: 'dawn', name: 'Dawn', hour: 6.4, description: 'Low sun, long shadows' },
  { id: 'day', name: 'Day', hour: 13.5, description: 'High sun, best visibility' },
  { id: 'dusk', name: 'Dusk', hour: 18.1, description: 'Golden hour, hazy horizon' },
  { id: 'night', name: 'Night', hour: 22.0, description: 'Runway and panel lighting' },
]
