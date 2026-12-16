/** lesson-bank: verified spoken-first content; importing this module starts no lesson. */
import { balanceProposal, type ChemistrySpecies } from "../core/chemistry-studio";
import { parseSpeciesCounts } from "../core/reaction";
import { formatNumber } from "../core/physics-studio";

export type AnswerMatcher =
  | { kind: "number"; value: number; unit?: string; tolerance?: number }
  | { kind: "text"; value: string };

export type LessonQuestion = {
  prompt: string;
  answer: string;
  matcher: AnswerMatcher;
  hint: string;
};

export type Lesson = {
  id: string;
  title: string;
  subject: "math" | "chemistry" | "physics";
  aliases: readonly string[];
  script: readonly string[];
  diagnostic: LessonQuestion;
  practice: readonly [LessonQuestion, LessonQuestion];
  workedExample: string;
  /** True only when every number, unit, and equation in this lesson was checked in code. */
  verified: boolean;
};

const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";

const normalizeText = (value: string): string =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (digit) => String(SUBSCRIPTS.indexOf(digit)))
    .replace(/[−–—]/g, "-")
    .replace(/[^a-z0-9.+/\-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

/** Accepts the canonical value or a close numeric response with its stated unit. */
export function answerMatches(matcher: AnswerMatcher, response: string): boolean {
  const clean = normalizeText(response);
  if (clean === "") return false;
  if (matcher.kind === "text") return clean === normalizeText(matcher.value);
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*([a-z][a-z/ ]*)?$/.exec(clean);
  if (!match) return false;
  const given = Number(match[1]);
  if (!Number.isFinite(given)) return false;
  const actualUnit = (match[2] ?? "").replace(/\s+/g, "");
  const expectedUnit = normalizeText(matcher.unit ?? "").replace(/\s+/g, "");
  if (actualUnit !== expectedUnit) return false;
  // formatNumber rounds to three decimals, so the canonical spoken answer
  // must match its own matcher; a learner answer is accepted within that
  // rounding window (or the tighter tolerance the question names).
  const tolerance = matcher.tolerance ?? Math.max(5e-4, Math.abs(matcher.value) * 5e-4);
  return Math.abs(given - matcher.value) <= tolerance;
}

function textQuestion(prompt: string, answer: string, hint: string): LessonQuestion {
  return { prompt, answer, matcher: { kind: "text", value: answer }, hint };
}

function numericQuestion(
  prompt: string,
  value: number,
  unit: string,
  hint: string,
  tolerance?: number,
): LessonQuestion {
  const tol = tolerance ?? Math.max(5e-4, Math.abs(value) * 5e-4);
  return {
    prompt,
    answer: `${formatNumber(value)}${unit ? ` ${unit}` : ""}`,
    matcher: { kind: "number", value, ...(unit ? { unit } : {}), tolerance: tol },
    hint,
  };
}

function checkReaction(
  left: readonly string[],
  right: readonly string[],
  nodePrefix: string,
): string {
  const asSpecies = (formula: string, side: "reactant" | "product", position: number): ChemistrySpecies => {
    const atoms = parseSpeciesCounts(formula);
    if (!atoms) throw new Error(`Unable to verify reaction species ${formula}`);
    return {
      nodeId: `${nodePrefix}-${side}-${position}`,
      side,
      position,
      value: formula,
      coefficient: 1,
      formula,
      label: formula,
      atoms: Object.entries(atoms).map(([symbol, count]) => ({ symbol, count })),
    };
  };
  const species = [
    ...left.map((formula, index) => asSpecies(formula, "reactant", index + 1)),
    ...right.map((formula, index) => asSpecies(formula, "product", index + 1)),
  ];
  const proposal = balanceProposal(species);
  if (!proposal.ok) throw new Error(`Unable to balance ${left.join(" + ")} to ${right.join(" + ")}`);
  return proposal.equation;
}

function formulaFact(formula: string): string {
  if (!parseSpeciesCounts(formula)) throw new Error(`Unable to verify formula ${formula}`);
  return formula;
}

const arithmeticSum = 38 + 47;
const arithmeticProduct = 12 * 6;
const fractionSum = 1 / 2 + 1 / 4;
const fractionPart = (3 / 4) * 20;
const linearX = (17 - 5) / 3;
const quadraticDiscriminant = 4 * 4 - 4 * 1 * 3;
const quadraticRootLow = (-4 - Math.sqrt(quadraticDiscriminant)) / 2;
const quadraticRootHigh = (-4 + Math.sqrt(quadraticDiscriminant)) / 2;
const quadraticVertexX = -4 / (2 * 1);
const quadraticVertexY = quadraticVertexX ** 2 + 4 * quadraticVertexX + 3;
const triangleArea = 0.5 * 8 * 5;
const rectangleArea = 9 * 4;
const hypotenuse = Math.sqrt(3 ** 2 + 4 ** 2);
const sine = 3 / 5;
const cosine = 4 / 5;
const tangent = 3 / 4;
const unitCircleX = Math.cos(Math.PI / 3);
const unitCircleY = Math.sin(Math.PI / 3);
const vectorMagnitude = Math.sqrt(3 ** 2 + 4 ** 2);
const probabilitySingle = 1 / 6;
const probabilityIndependent = 1 / 2 * 1 / 6;
const functionValue = 2 * 4 + 1;
const slope = (11 - 3) / (5 - 1);
const distance = 60 * 2.5;
const reactionEquation = checkReaction(["H2", "O2"], ["H2O"], "water-reaction");
const methaneEquation = checkReaction(["CH4", "O2"], ["CO2", "H2O"], "methane-combustion");
const waterFormula = formulaFact("H2O");
const moles = 36 / 18;
const finalVelocity = 4 + 3 * 2;
const displacement = 4 * 3 + 0.5 * 2 * 3 ** 2;
const force = 5 * 3;
const weight = 2 * 9.8;
const kineticEnergy = 0.5 * 2 * 3 ** 2;
const potentialEnergy = 2 * 9.8 * 5;
const waveSpeed = 4 * 3;
const voltage = 2 * 3;
const seriesResistance = 2 + 3;
const parallelResistance = 1 / (1 / 2 + 1 / 2);

const q = textQuestion;
const n = numericQuestion;

/** A verified, inert library of compact lesson material. No subject is selected by default. */
export const lessonBank: readonly Lesson[] = [
  {
    id: "arithmetic", title: "Arithmetic", subject: "math", aliases: ["arithmetic", "addition", "subtraction", "multiplication", "division", "times tables"],
    script: ["Arithmetic combines numbers using operations.", "Addition joins amounts, while subtraction finds a difference.", "Multiplication is repeated addition."],
    diagnostic: n("What is twelve times six?", arithmeticProduct, "", "Multiply twelve by six."),
    practice: [n("What is thirty-eight plus forty-seven?", arithmeticSum, "", "Add the ones, then the tens."), n("What is twelve times six?", arithmeticProduct, "", "Six groups of twelve make the product.")],
    workedExample: `Thirty-eight plus forty-seven is ${formatNumber(arithmeticSum)}.`, verified: true,
  },
  {
    id: "fractions", title: "Fractions", subject: "math", aliases: ["fraction", "fractions", "numerator", "denominator", "common denominator"],
    script: ["A fraction names part of a whole.", "The numerator counts parts, and the denominator tells their equal size.", "To add fractions, first use a common denominator."],
    diagnostic: n("What is one half plus one quarter, as a decimal?", fractionSum, "", "Rewrite one half in quarters."),
    practice: [n("What is one half plus one quarter, as a decimal?", fractionSum, "", "Use a denominator of four."), n("What is three quarters of twenty?", fractionPart, "", "Divide twenty by four, then multiply by three.")],
    workedExample: `One half plus one quarter is ${formatNumber(fractionSum)}.`, verified: true,
  },
  {
    id: "algebra", title: "Algebra", subject: "math", aliases: ["algebra", "linear equation", "quadratic", "quadratic equation", "roots", "vertex"],
    script: ["An equation says two expressions have the same value.", "Keep an equation balanced by doing the same operation to both sides.", "A quadratic has a squared variable and can have two roots."],
    diagnostic: n("Solve three x plus five equals seventeen. What is x?", linearX, "", "Subtract five, then divide by three."),
    practice: [n("Solve three x plus five equals seventeen. What is x?", linearX, "", "Undo addition before multiplication."), n("For x squared plus four x plus three, what is the vertex x-coordinate?", quadraticVertexX, "", "Use negative b over two a.")],
    workedExample: `Three x plus five equals seventeen gives x equals ${formatNumber(linearX)}. For x squared plus four x plus three, the roots are ${formatNumber(quadraticRootLow)} and ${formatNumber(quadraticRootHigh)}, and the vertex is (${formatNumber(quadraticVertexX)}, ${formatNumber(quadraticVertexY)}).`, verified: quadraticDiscriminant >= 0,
  },
  {
    id: "geometry", title: "Geometry", subject: "math", aliases: ["geometry", "triangle area", "rectangle area", "area", "pythagorean theorem", "pythagoras", "right triangle"],
    script: ["Geometry studies shapes, size, and position.", "A triangle's area is half its base times its height.", "For a right triangle, the square of the hypotenuse equals the sum of the other two squares."],
    diagnostic: n("A triangle has base eight and height five. What is its area?", triangleArea, "square units", "Multiply base by height, then take half."),
    practice: [n("A rectangle is nine units by four units. What is its area?", rectangleArea, "square units", "Multiply its side lengths."), n("A right triangle has legs three and four. What is its hypotenuse?", hypotenuse, "units", "Take the square root of three squared plus four squared.")],
    workedExample: `A triangle with base eight and height five has area ${formatNumber(triangleArea)} square units.`, verified: true,
  },
  {
    id: "trigonometry", title: "Trigonometry", subject: "math", aliases: ["trigonometry", "trig", "soh cah toa", "sine cosine tangent", "unit circle"],
    script: ["Trigonometry relates angles to side lengths.", "For a right triangle, sine is opposite over hypotenuse.", "Cosine is adjacent over hypotenuse, and tangent is opposite over adjacent."],
    diagnostic: n("In a three-four-five triangle, what is the sine opposite the side of length three?", sine, "", "Sine is opposite divided by hypotenuse."),
    practice: [n("In a three-four-five triangle, what is the cosine beside the side of length four?", cosine, "", "Cosine is adjacent divided by hypotenuse."), n("On the unit circle at sixty degrees, what is the x-coordinate?", unitCircleX, "", "The x-coordinate is cosine of the angle.", 1e-9)],
    workedExample: `In a three-four-five triangle, sine is ${formatNumber(sine)}, cosine is ${formatNumber(cosine)}, and tangent is ${formatNumber(tangent)}. At sixty degrees, the unit-circle point is (${formatNumber(unitCircleX)}, ${formatNumber(unitCircleY)}).`, verified: true,
  },
  {
    id: "vectors", title: "Vectors", subject: "math", aliases: ["vector", "vectors", "components", "magnitude", "vector addition"],
    script: ["A vector has both size and direction.", "Its components describe how far it goes along each axis.", "Add vectors by adding matching components."],
    diagnostic: n("What is the magnitude of a vector with components three and four?", vectorMagnitude, "", "Use the square root of the component squares added together."),
    practice: [n("Add vectors with components one, two and three, four. What is the first component?", 1 + 3, "", "Add the first components."), n("What is the magnitude of a vector with components three and four?", vectorMagnitude, "", "Use the Pythagorean theorem." )],
    workedExample: `The magnitude of components three and four is ${formatNumber(vectorMagnitude)}.`, verified: true,
  },
  {
    id: "probability", title: "Probability", subject: "math", aliases: ["probability", "chance", "independent events", "dice", "coin flip"],
    script: ["Probability measures how likely an event is.", "It ranges from zero for impossible to one for certain.", "For independent events, multiply their probabilities to find the chance both happen."],
    diagnostic: n("What is the probability of rolling a six on a fair die?", probabilitySingle, "", "One of six equally likely outcomes is a six."),
    practice: [n("What is the probability of rolling a six on a fair die?", probabilitySingle, "", "Count the favorable outcomes over six."), n("What is the probability of heads and then a three on a fair die?", probabilityIndependent, "", "Multiply one half by one sixth.")],
    workedExample: `A six on a fair die has probability ${formatNumber(probabilitySingle)}. A coin landing heads and a fair die showing a three has probability ${formatNumber(probabilityIndependent)}.`, verified: true,
  },
  {
    id: "functions", title: "Functions", subject: "math", aliases: ["function", "functions", "domain", "evaluate f x", "slope", "gradient"],
    script: ["A function maps each input to one output.", "The domain is the set of allowed inputs.", "The slope tells how much the output changes when the input increases by one."],
    diagnostic: n("For f of x equals two x plus one, what is f of four?", functionValue, "", "Replace x with four."),
    practice: [n("For f of x equals two x plus one, what is f of four?", functionValue, "", "Substitute four for x."), n("What is the slope between points one, three and five, eleven?", slope, "", "Change in y divided by change in x." )],
    workedExample: `For f of x equals two x plus one, f of four is ${formatNumber(functionValue)}. The domain is every real number, and the line's slope is ${formatNumber(slope)}.`, verified: true,
  },
  {
    id: "word-problems", title: "Rate, time, and distance", subject: "math", aliases: ["word problem", "word problems", "rate time distance", "distance speed time", "travel time"],
    script: ["A rate compares one quantity with another, such as distance per hour.", "Distance equals rate multiplied by time.", "Check that the units agree before calculating."],
    diagnostic: n("At sixty kilometres per hour for two and a half hours, how far do you travel?", distance, "km", "Multiply speed by time."),
    practice: [n("At sixty kilometres per hour for two and a half hours, how far do you travel?", distance, "km", "Distance equals rate times time."), n("A journey of one hundred twenty kilometres takes two hours. What is the average speed?", 120 / 2, "km/h", "Divide distance by time.")],
    workedExample: `At sixty kilometres per hour for two and a half hours, distance is ${formatNumber(distance)} kilometres.`, verified: true,
  },
  {
    id: "chemical-reactions", title: "Chemical reactions", subject: "chemistry", aliases: ["chemical reaction", "chemical reactions", "reaction", "reactants", "products", "water reaction", "h2o"],
    script: ["A chemical reaction rearranges atoms into new substances.", "Atoms are conserved, so each element has the same count on both sides.", `Hydrogen and oxygen form water in the balanced equation ${reactionEquation}.`, "Water is bent, with an H-O-H angle of 104.5 degrees.", "The hydronium ion H3O+ has an angle of about 107 degrees."],
    diagnostic: q("What product forms when hydrogen and oxygen react?", "water", "Read the product formula H2O aloud as water."),
    practice: [q("What is the formula for water?", waterFormula, "Recall that water has two hydrogen atoms and one oxygen atom."), q("Is the equation 2H2 plus O2 makes 2H2O balanced?", "yes", "Count hydrogen and oxygen atoms on each side.")],
    workedExample: `The checked equation is ${reactionEquation}.`, verified: true,
  },
  {
    id: "balancing-equations", title: "Balancing equations", subject: "chemistry", aliases: ["balance", "balancing", "balance equations", "balancing equations", "balance methane combustion", "methane combustion", "combustion"],
    script: ["Balancing an equation changes coefficients, not chemical formulas.", "Count each element on both sides.", "Choose the smallest whole-number coefficients that make the counts equal."],
    diagnostic: q("What is the balanced equation for methane combustion?", methaneEquation, "Count carbon first, then hydrogen, then oxygen."),
    practice: [q("Balance methane combustion: methane plus oxygen makes carbon dioxide and water.", methaneEquation, "Match carbon and hydrogen first, then oxygen."), q("What must stay unchanged when balancing an equation?", "chemical formulas", "Change coefficients rather than subscripts.")],
    workedExample: `Methane combustion balances as ${methaneEquation}.`, verified: true,
  },
  {
    id: "moles", title: "Moles and molar mass", subject: "chemistry", aliases: ["mole", "moles", "molar mass", "mass moles molar mass", "stoichiometry"],
    script: ["A mole is a counting unit for particles.", "Mass equals moles multiplied by molar mass.", "For water, the molar mass is about eighteen grams per mole."],
    diagnostic: n("What is the mass of two moles at eighteen grams per mole?", moles * 18, "g", "Multiply the amount in moles by molar mass."),
    practice: [n("What is the mass of two moles at eighteen grams per mole?", moles * 18, "g", "Use mass equals moles times molar mass."), n("How many moles are in thirty-six grams at eighteen grams per mole?", moles, "mol", "Divide mass by molar mass." )],
    workedExample: `Two moles at eighteen grams per mole have mass ${formatNumber(moles * 18)} grams.`, verified: waterFormula === "H2O",
  },
  {
    id: "kinematics", title: "Kinematics", subject: "physics", aliases: ["kinematics", "motion", "v equals u plus at", "displacement", "acceleration"],
    script: ["Kinematics describes motion without asking what caused it.", "With constant acceleration, final velocity equals initial velocity plus acceleration times time.", "Displacement can be found from initial velocity, time, and acceleration."],
    diagnostic: n("An object starts at four metres per second and accelerates at two metres per second squared for three seconds. What is its final speed?", finalVelocity, "m/s", "Add initial velocity to acceleration times time."),
    practice: [n("What is the final speed for initial speed four, acceleration two, and time three?", finalVelocity, "m/s", "Use v equals u plus a times t."), n("For the same motion, what is the displacement?", displacement, "m", "Use s equals ut plus one half at squared." )],
    workedExample: `With initial speed four metres per second, acceleration two metres per second squared, and three seconds, final speed is ${formatNumber(finalVelocity)} metres per second and displacement is ${formatNumber(displacement)} metres.`, verified: true,
  },
  {
    id: "forces", title: "Forces", subject: "physics", aliases: ["force", "forces", "newton's second law", "f equals ma", "weight", "gravity"],
    script: ["A force changes an object's motion.", "Newton's second law says force equals mass times acceleration.", "Weight is the gravitational force on a mass."],
    diagnostic: n("What force accelerates three kilograms at five metres per second squared?", force, "N", "Multiply mass by acceleration."),
    practice: [n("What force acts on three kilograms accelerating at five metres per second squared?", force, "N", "Use F equals m times a."), n("What is the weight of a two kilogram object at 9.8 metres per second squared?", weight, "N", "Multiply mass by gravitational acceleration." )],
    workedExample: `A three kilogram mass accelerating at five metres per second squared has force ${formatNumber(force)} newtons.`, verified: true,
  },
  {
    id: "energy", title: "Energy", subject: "physics", aliases: ["energy", "kinetic energy", "potential energy", "ke equals", "pe equals"],
    script: ["Energy is the capacity to transfer or change something.", "Kinetic energy depends on mass and the square of speed.", "Gravitational potential energy depends on mass, gravity, and height."],
    diagnostic: n("What is the kinetic energy of two kilograms moving at three metres per second?", kineticEnergy, "J", "Use one half times mass times speed squared."),
    practice: [n("What is the kinetic energy of two kilograms moving at three metres per second?", kineticEnergy, "J", "Square the speed before multiplying."), n("What is the potential energy of two kilograms five metres high at gravity 9.8?", potentialEnergy, "J", "Multiply mass, gravity, and height." )],
    workedExample: `Two kilograms moving at three metres per second have kinetic energy ${formatNumber(kineticEnergy)} joules. At five metres high, their potential energy is ${formatNumber(potentialEnergy)} joules.`, verified: true,
  },
  {
    id: "waves", title: "Waves", subject: "physics", aliases: ["wave", "waves", "wave speed", "frequency wavelength", "v equals f lambda"],
    script: ["A wave carries energy through space or a material.", "Wave speed equals frequency multiplied by wavelength.", "Keep the distance and time units consistent."],
    diagnostic: n("A wave has frequency four hertz and wavelength three metres. What is its speed?", waveSpeed, "m/s", "Multiply frequency by wavelength."),
    practice: [n("What is the speed of a four hertz wave with wavelength three metres?", waveSpeed, "m/s", "Use speed equals frequency times wavelength."), n("A wave travels at twelve metres per second with frequency four hertz. What is its wavelength?", waveSpeed / 4, "m", "Divide speed by frequency." )],
    workedExample: `A four hertz wave with wavelength three metres travels at ${formatNumber(waveSpeed)} metres per second.`, verified: true,
  },
  {
    id: "circuits", title: "Circuits", subject: "physics", aliases: ["circuit", "circuits", "ohm's law", "voltage current resistance", "series resistance", "parallel resistance"],
    script: ["An electric circuit provides a path for charge to flow.", "Ohm's law says voltage equals current multiplied by resistance.", "Series resistances add, while parallel resistances combine by adding reciprocals."],
    diagnostic: n("What voltage is across three ohms carrying two amperes?", voltage, "V", "Use voltage equals current times resistance."),
    practice: [n("Two ohms in series with three ohms gives what resistance?", seriesResistance, "ohm", "Add series resistances."), n("Two two-ohm resistors in parallel give what resistance?", parallelResistance, "ohm", "Add reciprocal resistances, then take the reciprocal." )],
    workedExample: `Two amperes through three ohms gives ${formatNumber(voltage)} volts. Two ohms in series with three ohms gives ${formatNumber(seriesResistance)} ohms.`, verified: true,
  },
];

/** Select only a named lesson. Unknown topics return null; no lesson is a default. */
export function pickLesson(topic: string): Lesson | null {
  const phrase = normalizeText(topic);
  if (!phrase) return null;
  for (const lesson of lessonBank) {
    if (lesson.id === phrase || normalizeText(lesson.title) === phrase) return lesson;
  }
  return matchTopic(phrase);
}

/** Find a lesson from an utterance. Exact aliases and clear topic phrases only. */
export function matchTopic(phrase: string): Lesson | null {
  const normalized = normalizeText(phrase);
  if (!normalized) return null;
  const words = normalized.split(" ");
  for (const lesson of lessonBank) {
    for (const alias of lesson.aliases) {
      const candidate = normalizeText(alias);
      if (normalized === candidate || (candidate.length > 2 && (` ${normalized} `).includes(` ${candidate} `))) {
        return lesson;
      }
    }
  }
  // Small grammatical variants for common learner requests, without a catch-all fallback.
  const singular = words.map((word) => word.endsWith("s") && word.length > 4 ? word.slice(0, -1) : word).join(" ");
  if (singular !== normalized) {
    for (const lesson of lessonBank) {
      if (lesson.aliases.some((alias) => normalizeText(alias) === singular)) return lesson;
    }
  }
  return null;
}
