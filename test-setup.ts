import fc from 'fast-check';

// 200 runs locally; CI sets FC_RUNS=2000. Seeds are printed on failure so counterexamples reproduce.
fc.configureGlobal({ numRuns: Number(process.env.FC_RUNS ?? 200) });
