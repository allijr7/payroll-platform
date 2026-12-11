// ---------------------------------------------------------------------------------------------
// Everything the LAW decides lives in this one file: the rates, the limits and the bands, each with
// the date it took effect. Nothing else in the system contains a statutory number.
//
// To change a rate, ADD a new entry with its start date. Never edit an old one: payroll for an old
// month must keep using the rates that applied THEN.
//
// Last checked against KRA, NSSF and published tax alerts on 7 November 2026.
// ---------------------------------------------------------------------------------------------

export const RATES_CHECKED_ON = '2026-11-07'

// The engine works for months from January 2025. Before that the rules were built differently (until
// 27 December 2024 the housing levy and SHIF earned a 15% RELIEF instead of being deducted from taxable
// pay), so older months would need their own rule set. Asking for one is refused, never guessed.
export const FIRST_SUPPORTED_PERIOD = '2025-01'

// NSSF raises its limits every February. The limits below were the latest published when this was
// last checked, so months after January 2027 should be treated with care until new limits are added.
export const RATES_VALID_THROUGH = '2027-01'

// Rates are whole numbers of "basis points": 1 basis point is 0.01%, so 6% is 600 and 2.75% is 275.
// Whole numbers keep the arithmetic exact.
export const BASIS_POINTS = 10_000n

interface Dated<T> {
  effectiveFrom: string // the first day the figures apply
  value: T
}

// NSSF (National Social Security Fund Act 2013), in phases. 6% of pay from the employee and 6% from the
// employer, on pay up to the upper limit. Pay up to the lower limit is "Tier I", the rest "Tier II".
export const NSSF_RATE_BP = 600
export interface NssfLimits {
  lowerEarningsLimit: string
  upperEarningsLimit: string
}
export const NSSF_LIMITS: Dated<NssfLimits>[] = [
  { effectiveFrom: '2024-02-01', value: { lowerEarningsLimit: '7000.00', upperEarningsLimit: '36000.00' } }, // year 2
  { effectiveFrom: '2025-02-01', value: { lowerEarningsLimit: '8000.00', upperEarningsLimit: '72000.00' } }, // year 3
  { effectiveFrom: '2026-02-01', value: { lowerEarningsLimit: '9000.00', upperEarningsLimit: '108000.00' } }, // year 4
]

// SHIF (Social Health Insurance Fund), paid by the employee, replacing NHIF from 1 October 2024:
// 2.75% of gross pay with a minimum of KES 300 and no maximum.
export interface ShifRule {
  rateBp: number
  minimum: string
}
export const SHIF_RULES: Dated<ShifRule>[] = [{ effectiveFrom: '2024-10-01', value: { rateBp: 275, minimum: '300.00' } }]

// Affordable Housing Levy: 1.5% from the employee and 1.5% from the employer, on gross pay, no maximum.
export interface HousingLevyRule {
  employeeBp: number
  employerBp: number
}
export const HOUSING_LEVY_RULES: Dated<HousingLevyRule>[] = [{ effectiveFrom: '2024-03-01', value: { employeeBp: 150, employerBp: 150 } }]

// PAYE (income tax), monthly. Each band is taxed at its own rate; "upTo" null means "no upper limit".
// The monthly personal relief comes off the tax that results. Unchanged by the Finance Act 2026.
export interface PayeBand {
  upTo: string | null
  rateBp: number
}
export interface PayeRule {
  bands: PayeBand[]
  personalRelief: string
}
export const PAYE_RULES: Dated<PayeRule>[] = [
  {
    effectiveFrom: '2023-07-01',
    value: {
      bands: [
        { upTo: '24000.00', rateBp: 1000 }, // first 24,000 at 10%
        { upTo: '32333.00', rateBp: 2500 }, // the next 8,333 at 25%
        { upTo: '500000.00', rateBp: 3000 }, // the next 467,667 at 30%
        { upTo: '800000.00', rateBp: 3250 }, // the next 300,000 at 32.5%
        { upTo: null, rateBp: 3500 }, // everything above 800,000 at 35%
      ],
      personalRelief: '2400.00',
    },
  },
]

export interface StatutoryRates {
  nssf: NssfLimits
  shif: ShifRule
  housingLevy: HousingLevyRule
  paye: PayeRule
}

// The entry that applies on a day: the latest one that has started by then
function pick<T>(entries: Dated<T>[], date: string, what: string): T {
  const applicable = entries.filter((entry) => entry.effectiveFrom <= date).at(-1)
  if (!applicable) throw new Error(`No ${what} rate is on file for ${date}`)
  return applicable.value
}

export function isSupportedPeriod(period: string): boolean {
  return period >= FIRST_SUPPORTED_PERIOD
}

// All the rates that apply on one day. Refuses a month the engine does not cover.
export function ratesOn(date: string): StatutoryRates {
  if (!isSupportedPeriod(date.slice(0, 7))) {
    throw new Error(`Payroll can be worked out from ${FIRST_SUPPORTED_PERIOD} onwards, not for ${date.slice(0, 7)}`)
  }
  return {
    nssf: pick(NSSF_LIMITS, date, 'NSSF'),
    shif: pick(SHIF_RULES, date, 'SHIF'),
    housingLevy: pick(HOUSING_LEVY_RULES, date, 'housing levy'),
    paye: pick(PAYE_RULES, date, 'PAYE'),
  }
}