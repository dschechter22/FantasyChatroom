// Letter grades shared by the report cards and the move grades.

// A z-score within one season's league to a letter: about a quarter of a
// standard deviation per step, B- centred on average.
export function curveLetter(z) {
  const cuts = [[1.5, 'A+'], [1, 'A'], [0.65, 'A-'], [0.35, 'B+'], [0.1, 'B'], [-0.15, 'B-'], [-0.4, 'C+'], [-0.65, 'C'], [-0.9, 'C-'], [-1.15, 'D+'], [-1.4, 'D'], [-1.65, 'D-']]
  for (const [c, l] of cuts) if (z >= c) return l
  return 'F'
}

export const GPA = { 'A+': 4.3, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 }

export function gpaLetter(g) {
  const cuts = [[4.15, 'A+'], [3.85, 'A'], [3.5, 'A-'], [3.15, 'B+'], [2.85, 'B'], [2.5, 'B-'], [2.15, 'C+'], [1.85, 'C'], [1.5, 'C-'], [1.15, 'D+'], [0.85, 'D'], [0.5, 'D-']]
  for (const [c, l] of cuts) if (g >= c) return l
  return 'F'
}
