import { z } from 'zod';

// The page's security policy forbids building code from text, which Zod otherwise tries for speed.
z.config({ jitless: true });

/** Parts of the reef that can be held back until the player has been taught them. */
export const REEF_MECHANICS = ['hall', 'silt', 'warmth', 'reserve', 'dive', 'trap'] as const;

/** Parts of the coast that can be held back until the player has been taught them. */
export const MECHANICS = ['farm', 'heat', 'oil', 'ferry', 'scout', 'salt', 'bank'] as const;

/** Parts of the sky that can be held back until the player has been taught them. */
export const SKY_MECHANICS = ['east', 'fuel', 'thunder', 'ballast', 'high', 'clouds'] as const;

/** Parts of the leaf that can be held back until the player has been taught them. */
export const LEAF_MECHANICS = ['buds', 'holes', 'curl'] as const;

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

/** Something the weather carries because of what was done or left undone. Nobody holds it open, so it has no rhythm. */
const carried = <U extends 'soil' | 'heat' | 'water' | 'light'>(unit: U) =>
  z.strictObject({
    unit: z.literal(unit),
    delayBeats: positive.max(60),
    grainsPerBeat: z.literal(1),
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
  reefSiltUnits: z.strictObject({ west: count, east: count }),
  corals: z.array(circle).min(1).max(16),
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
      food: z.string().min(1),
      fish: z.string().min(1),
      herbs: z.string().min(1),
    }),
    routes: z.strictObject({
      'surface-light': route('light'),
      'reef-rain': route('water'),
      'river-silt': carried('soil'),
      'lamp-warmth': carried('heat'),
      'vent-warmth': carried('heat'),
      'cloud-rain': carried('water'),
      moonlight: carried('light'),
      'bank-rain': carried('water'),
      'bank-light': carried('light'),
      'leaf-drip': carried('water'),
      'leaf-glint': carried('light'),
    }),
    /** Who lives in each town, and the slow loops that feed and mend it. The same law holds above and below. */
    town: z.strictObject({
      /** Nights before a keeper may hand their world on. */
      seasonNights: positive,
      handsMost: positive.max(6),
      skillTides: positive.max(3),
      hurtNights: positive,
      lostNights: positive,
      larder: z.strictObject({ start: count, capacity: positive }),
      fish: z.strictObject({
        start: positive,
        capacity: positive,
        line: positive,
        net: positive,
        netWaste: count,
        /** Fish it takes to raise one young a night. */
        parents: positive,
        /** How many wander in when none are left, so no mistake is ever permanent. */
        strays: positive,
        thin: positive,
      }),
      garden: z.strictObject({ coast: count, reefPlain: count, reefFed: count, reefSoil: positive }),
      tool: z.strictObject({
        timber: positive,
        nights: positive,
        uses: positive,
        winchLight: positive,
        winchBeats: positive,
        screenHeat: positive,
      }),
      boat: z.strictObject({ everyNights: positive, wake: count }),
      /** What each person too weary to work costs the lamp, and the spring. */
      wearyLight: count,
      wearyHeat: count,
    }),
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
      pier: circle,
      timberFromWillow: positive,
      timberFromPier: positive,
      timberToMendFerry: positive,
      reedWater: positive,
    }),
    lessons: z.strictObject({
      ferrySailsAt: count,
      lingerBeats: count.max(20),
      nights: z
        .array(
          z.strictObject({
            name: z.enum(['lamp', 'farm', 'heat', 'ferry', 'scout', 'salt', 'bank']),
            uses: z.array(z.enum(MECHANICS)),
          }),
        )
        .min(1),
    }),
    naturalRain: z.strictObject({ showers: range, beatsEach: range, grainsPerBeat: positive }),
    reef: z.strictObject({
      naturalLightUnitsPerBed: positive,
      lightFallsWithinBeats: positive,
      lightBlockedPerSoil: positive,
      oxygenPerLight: positive,
      townOxygenUnits: positive,
      diveOxygenUnits: positive,
      reserveOxygenUnits: count,
      beds: z.strictObject({ west: circle, east: circle }),
      homes: z.strictObject({ nursery: circle, hall: circle, workshop: circle }),
      intake: circle,
      chimneys: z.strictObject({ west: circle, east: circle }),
      bubble: z.strictObject({
        grains: positive,
        mostAfloat: positive,
        risePerBeat: count,
        swayMax: count,
        swayHoldBeats: positive,
        glideTenths: count.max(9),
        hull: positive,
        freeBeats: positive,
        lostToCoral: count,
        surfaceAt: positive,
        sideAt: positive,
      }),
      current: z.strictObject({
        shortest: positive,
        longest: positive,
        strongFrom: positive,
        halfWidth: positive,
        gentle: z.strictObject({ push: positive, heat: positive }),
        strong: z.strictObject({ push: positive, heat: positive }),
        flushGrains: positive,
      }),
      spring: z.strictObject({
        start: count,
        capacity: positive,
        rechargePerTide: positive,
        clogLoss: count,
        clogMax: positive,
      }),
      reserveTrickleBeats: positive,
      reserveStirsSilt: count,
      diveBeats: positive,
      lessonLightEveryBeats: positive,
      lessonSilt: count,
      /** Which beats of the trap lesson the river runs brown. */
      lessonRiverBeats: range,
      trapHeat: positive,
      lessons: z
        .array(
          z.strictObject({
            name: z.enum(['bubble', 'hall', 'silt', 'warmth', 'dive', 'trap']),
            uses: z.array(z.enum(REEF_MECHANICS)),
          }),
        )
        .min(1),
    }),
    sky: z.strictObject({
      ceiling: positive,
      edge: positive,
      layers: positive,
      wind: range,
      raft: z.strictObject({
        start: point,
        lift: positive,
        sink: positive,
        riseMost: positive,
        sinkMost: positive,
      }),
      gardens: z.strictObject({ west: circle, east: circle, high: circle }),
      gardenWater: positive,
      tank: z.strictObject({ capacity: positive, perBeat: positive, cloudTop: positive }),
      store: z.strictObject({ start: count, capacity: positive, perTide: positive }),
      /** Wood each garden gives back after a good night. */
      wood: z.strictObject({ west: count, east: count, high: count }),
      warmAir: z.strictObject({
        from: count,
        to: positive,
        top: positive,
        lift: positive,
        spells: range,
        beatsEach: range,
      }),
      thunder: z.strictObject({ y: coordinate, r: positive, reach: range, spills: positive }),
      ballast: positive,
      part: z.strictObject({ heat: positive, beats: positive, moonEvery: positive }),
      /** Of every this many grains of warm water rising under the raft, one is caught and never falls as rain. */
      catchOneIn: positive,
      lessons: z
        .array(
          z.strictObject({
            name: z.enum(['rise', 'winds', 'fuel', 'thunder', 'ballast']),
            uses: z.array(z.enum(SKY_MECHANICS)),
          }),
        )
        .min(1),
    }),
    /** A world on one willow leaf. Its nights are shorter, and it meets the coast only in averages. */
    leaf: z.strictObject({
      beatsPerNight: positive,
      blade: z.strictObject({
        stem: positive,
        tip: positive,
        widest: positive,
        narrowest: positive,
        stemMouth: positive,
      }),
      buds: z.strictObject({ near: circle, west: circle, east: circle }),
      budWater: positive,
      dew: z.strictObject({ every: positive, grains: positive, most: positive, settles: range }),
      roll: z.strictObject({
        push: positive,
        slipTenths: positive.max(9),
        fastest: positive,
        leanMost: positive,
      }),
      holes: z.strictObject({ count: range, r: positive, clear: count }),
      store: z.strictObject({
        start: count,
        capacity: positive,
        sunEvery: positive,
        perStemGrain: count,
      }),
      curl: z.strictObject({ light: positive, beats: positive }),
      shinesAt: positive,
      /** Beats in one look between the two scales, and how many of them have to show something before it counts. */
      sampling: z.strictObject({
        beats: positive,
        rain: positive,
        light: positive,
        drips: positive,
        shine: positive,
      }),
      lessons: z
        .array(
          z.strictObject({ name: z.enum(['lean', 'holes', 'curl']), uses: z.array(z.enum(LEAF_MECHANICS)) }),
        )
        .min(1),
    }),
    bank: z.strictObject({
      plots: positive,
      stormWaterUnits: positive,
      capturedUnits: count,
      estuaryUnits: count,
      airUnits: count,
      soilUnitsPerBarePlot: positive,
      trapUnits: positive,
      soilStartUnits: positive,
      soilPerTideUnits: count,
      stormBeats: positive,
      stormStartsWithin: range,
      /** The bed the river runs out over. */
      mouth: z.enum(['west', 'east']),
      barrelEveryBeats: positive,
    }),
    tides: z.strictObject({ first: tide, 'silted-west': tide, 'silted-east': tide }),
  })
  .superRefine((rules, ctx) => {
    const { coast, bank } = rules;
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });

    if (bank.capturedUnits + bank.estuaryUnits + bank.airUnits !== bank.stormWaterUnits) {
      fail('storm water does not add up');
    }
    // The storm falls evenly, and whatever runs off carries at most one grain of soil a beat.
    for (const part of ['capturedUnits', 'estuaryUnits', 'airUnits'] as const) {
      if ((bank[part] * rules.grainsPerUnit) % bank.stormBeats !== 0) fail(`${part} do not fall evenly`);
    }
    if (bank.estuaryUnits * rules.grainsPerUnit !== bank.stormBeats) fail('runoff must be one grain a beat');
    if (bank.stormStartsWithin[1] + bank.stormBeats >= rules.beatsPerTide)
      fail('the storm outlasts the tide');
    if (coast.timberFromPier < coast.timberToMendFerry) fail('the pier alone could not mend the ferry');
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
    const { reef, sky, leaf } = rules;
    if (leaf.blade.stem >= leaf.blade.tip) fail('the leaf is back to front');
    if (leaf.dew.most * leaf.dew.grains < leaf.budWater) fail('a bud could never be filled');
    for (const needed of ['rain', 'light', 'drips', 'shine'] as const) {
      if (leaf.sampling[needed] > leaf.sampling.beats) fail(`${needed} could never be noticed across scales`);
    }
    if (sky.raft.lift <= sky.raft.sink) fail('a burning raft would still sink');
    if (sky.raft.start.y > sky.ceiling) fail('the raft starts above the sky');
    if (sky.ballast > sky.tank.capacity) fail('the tank could never hold enough to drop');
    if (sky.catchOneIn < 2) fail('the sky could take all of the rain');
    const { current, spring } = reef;
    if (reef.naturalLightUnitsPerBed * rules.grainsPerUnit > reef.lightFallsWithinBeats) {
      fail('a bed cannot receive that much light one grain at a time');
    }
    if (reef.lightFallsWithinBeats > rules.beatsPerTide) fail('light would fall after the tide turns');
    if (current.shortest >= current.strongFrom || current.strongFrom >= current.longest) {
      fail('current lengths are out of order');
    }
    if (spring.start > spring.capacity) fail('the spring starts over capacity');
    if (spring.rechargePerTide <= spring.clogLoss * spring.clogMax)
      fail('a clogged spring could never refill');
    if (rules.grainsPerUnit % reef.bubble.grains !== 0) fail('bubbles do not divide a unit of air evenly');
    const reefTaught = new Set(reef.lessons.flatMap(({ uses }) => uses));
    for (const mechanic of REEF_MECHANICS) {
      if (!reefTaught.has(mechanic)) fail(`no reef lesson teaches ${mechanic}`);
    }
    const taught = new Set(rules.lessons.nights.flatMap(({ uses }) => uses));
    for (const mechanic of MECHANICS) if (!taught.has(mechanic)) fail(`no lesson teaches ${mechanic}`);
    if (rules.lessons.ferrySailsAt >= rules.beatsPerTide) fail('the lesson ferry would never sail');
    for (const [name, { sailsAt }] of Object.entries(coast.boats)) {
      if (sailsAt >= rules.beatsPerTide) fail(`the ${name} would never sail`);
    }
    for (const [name, { siltedBed, shoals, corals }] of Object.entries(rules.tides)) {
      const places = [...Object.values(reef.homes), ...Object.values(reef.beds), reef.intake];
      for (const coral of corals) {
        if (places.some((place) => Math.hypot(place.x - coral.x, place.y - coral.y) < place.r + coral.r)) {
          fail(`${name}: coral grows over a home, a bed or the intake`);
        }
      }
      if (name !== 'first' && !siltedBed) fail(`${name} has no obstruction`);
      for (const shoal of shoals) {
        const gap = Math.hypot(shoal.x - coast.harbour.x, shoal.y - coast.harbour.y);
        if (gap < shoal.r + coast.harbour.r) fail(`${name}: a shoal blocks the harbour mouth`);
        const berth = Math.hypot(shoal.x - coast.pier.x, shoal.y - coast.pier.y);
        if (berth < shoal.r + coast.pier.r) fail(`${name}: a shoal blocks the pier`);
      }
    }
  });

export type TideFamily = z.infer<typeof tideFamilySchema>;
