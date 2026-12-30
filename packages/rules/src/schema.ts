import { z } from 'zod';

// The page's security policy forbids building code from text, which Zod otherwise tries for speed.
z.config({ jitless: true });

/** Parts of the coast that can be held back until the player has been taught them. */
export const MECHANICS = ['farm', 'heat', 'oil', 'ferry', 'scout', 'salt'] as const;

const count = z.number().int().nonnegative();
const positive = z.number().int().positive();
const coordinate = z.number().int().min(-2000).max(2000);
const point = z.strictObject({ x: coordinate, y: coordinate });
const circle = z.strictObject({ x: coordinate, y: coordinate, r: positive });
const range = z.tuple([positive, positive]).refine(([low, high]) => low <= high, 'range is reversed');

const route = <U extends 'light' | 'water'>(unit: U) =>
  z.strictObject({
    unit: z.literal(unit),
    delayBeats: positive.max(60),
    grainsPerBeat: z.literal(1),
    maxHoldBeats: positive.max(8),
    recoveryBeats: positive.max(8),
    expiryBeats: positive.max(60),
  });

const beamMode = z.strictObject({ reach: positive, sight: positive, heatPerBeat: positive });

const boat = z.strictObject({
  x: coordinate,
  y: coordinate,
  jitter: count,
  sailsAt: count,
  crates: positive,
});

const tide = z.strictObject({
  clue: z.string().min(1),
  siltedBed: z.enum(['west', 'east']).nullable(),
  shoals: z.array(circle).min(1).max(16),
});

/** Strict objects refuse unknown keys, so an extra route or a misspelt unit cannot slip in. */
export const tideFamilySchema = z
  .strictObject({
    family: z.literal('tide-family'),
    version: z.literal(1),
    status: z.enum(['candidate', 'frozen']),
    beatMs: z.literal(500),
    beatsPerTide: positive,
    grainsPerUnit: positive,
    units: z.strictObject({
      light: z.string().min(1),
      water: z.string().min(1),
      heat: z.string().min(1),
      oxygen: z.string().min(1),
      soil: z.string().min(1),
      cargo: z.string().min(1),
      timber: z.string().min(1),
    }),
    routes: z.strictObject({ 'surface-light': route('light'), 'reef-rain': route('water') }),
    coast: z.strictObject({
      lighthouse: point,
      harbour: circle,
      boats: z.strictObject({ skiff: boat, ferry: boat }),
      wreck: circle,
      beds: z.strictObject({ west: circle, east: circle }),
      lamp: z.strictObject({ start: count, capacity: positive, rechargePerTide: positive }),
      lens: z.strictObject({
        narrow: beamMode,
        broad: beamMode,
        coolPerBeat: positive,
        heatLimit: positive,
        relightAt: count,
        saltStart: count,
        saltMax: positive,
        saltPerTide: count,
        saltReachLoss: count,
        clearSaltWater: positive,
      }),
      boat: z.strictObject({
        speed: positive,
        driftShoreward: count,
        windMax: count,
        windHoldBeats: positive,
        memoryBeats: count,
        hull: positive,
        refloatBeats: positive,
        refloatClearance: positive,
      }),
      storeCapacity: positive,
      scoutLightBeats: positive,
      scoutTimber: positive,
      cistern: z.strictObject({ start: count, capacity: positive, handPumpEveryBeats: positive }),
      terraceWater: positive,
      timberStart: count,
    }),
    lessons: z.strictObject({
      ferrySailsAt: count,
      lingerBeats: count.max(20),
      nights: z
        .array(
          z.strictObject({
            name: z.enum(['lamp', 'farm', 'heat', 'ferry', 'scout', 'salt']),
            uses: z.array(z.enum(MECHANICS)),
          }),
        )
        .min(1),
    }),
    naturalRain: z.strictObject({ showers: range, beatsEach: range, grainsPerBeat: positive }),
    reef: z.strictObject({
      naturalLightUnitsPerBed: positive,
      naturalLightFlickerBeats: positive,
      lightBlockedPerSoil: positive,
      oxygenPerLight: positive,
      townOxygenUnits: positive,
      diveOxygenUnits: positive,
      reserveOxygenUnits: count,
      pumpWarmWaterPerTide: positive,
    }),
    bank: z.strictObject({
      plots: positive,
      stormWaterUnits: positive,
      capturedUnits: count,
      estuaryUnits: count,
      airUnits: count,
      soilUnitsPerBarePlot: positive,
      trapUnits: count,
    }),
    tides: z.strictObject({ first: tide, 'silted-west': tide, 'silted-east': tide }),
  })
  .superRefine((rules, ctx) => {
    const { coast, bank } = rules;
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });

    if (bank.capturedUnits + bank.estuaryUnits + bank.airUnits !== bank.stormWaterUnits) {
      fail('storm water does not add up');
    }
    if (coast.lamp.start > coast.lamp.capacity) fail('the lamp starts over capacity');
    if (coast.cistern.start > coast.cistern.capacity) fail('the cistern starts over capacity');
    if (coast.lens.relightAt >= coast.lens.heatLimit) fail('an overheated lens could never relight');
    if (coast.lens.saltStart > coast.lens.saltMax) fail('the lens starts over its salt limit');
    if (coast.lens.narrow.reach <= coast.lens.saltMax * coast.lens.saltReachLoss) {
      fail('salt could blind the lens completely');
    }
    if (coast.lens.broad.reach >= coast.lens.narrow.reach) fail('a broad beam must reach less far');
    // Without this the keeper could be stranded by a neighbour who never answers.
    if (Math.floor(rules.beatsPerTide / coast.cistern.handPumpEveryBeats) < coast.terraceWater) {
      fail('the hand pump cannot keep the terraces alive on its own');
    }
    const taught = new Set(rules.lessons.nights.flatMap(({ uses }) => uses));
    for (const mechanic of MECHANICS) if (!taught.has(mechanic)) fail(`no lesson teaches ${mechanic}`);
    if (rules.lessons.ferrySailsAt >= rules.beatsPerTide) fail('the lesson ferry would never sail');
    for (const [name, { sailsAt }] of Object.entries(coast.boats)) {
      if (sailsAt >= rules.beatsPerTide) fail(`the ${name} would never sail`);
    }
    for (const [name, { siltedBed, shoals }] of Object.entries(rules.tides)) {
      if (name !== 'first' && !siltedBed) fail(`${name} has no obstruction`);
      for (const shoal of shoals) {
        const gap = Math.hypot(shoal.x - coast.harbour.x, shoal.y - coast.harbour.y);
        if (gap < shoal.r + coast.harbour.r) fail(`${name}: a shoal blocks the harbour mouth`);
      }
    }
  });

export type TideFamily = z.infer<typeof tideFamilySchema>;
