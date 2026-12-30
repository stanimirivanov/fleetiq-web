import { sample, vehicles } from './fleet.ts';

for (const vehicle of vehicles)
  for (let tick = 0; tick < 60; tick++) {
    console.log(
      JSON.stringify({ vehicle, tick, frame: sample(vehicle, tick) }),
    );
  }
