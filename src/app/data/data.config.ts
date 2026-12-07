/** Build-time data source. `ng build --configuration demo|share` swaps this file for data.config.mock.ts. */
export type DataMode = 'mock' | 'http';
export const DATA_MODE: DataMode = 'http';
