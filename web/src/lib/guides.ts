// Study guides (T-175): how to study, with our own worked examples. They hold no
// exam facts (D-003); fact pages are T-017. A guide is a draft until a named
// person has read it (D-018): a draft is noindex, stays out of the sitemap and
// says so on the page. To publish one, fill in reviewedBy and reviewedOn.

export type GuideExample = {
  question: string;
  method: string;
  answer: string;
};

export type GuideSection = {
  heading: string;
  text?: string;
  points?: string[];
  examples?: GuideExample[];
};

export type Guide = {
  slug: string;
  title: string;
  summary: string;
  reviewedBy: string | null;
  reviewedOn: string | null;
  sections: GuideSection[];
};

export const guides: Guide[] = [
  {
    slug: "study-week",
    title: "Plan your study week",
    summary:
      "A simple weekly routine that leaves room for school, work and a bad day.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Start from the hours you really have",
        text: "Write down last week as it actually went. Mark the gaps where you could sit down without being interrupted. Plan for those gaps only, because a plan built on hours you do not have fails in the first week.",
      },
      {
        heading: "One block, one job",
        points: [
          "Study in blocks of about 45 minutes, then take a short break away from the screen.",
          "Give each block one job you can finish, such as “percentage change” rather than “maths”.",
          "Begin with the subject you like least, while you are still fresh.",
          "End by writing the first step of the next block, so you can start without deciding.",
        ],
      },
      {
        heading: "A week that repeats",
        points: [
          "Four days: one new topic and one short review of an older one.",
          "One day: mixed practice, so you have to work out which method a question needs.",
          "One day: redo the questions you got wrong.",
          "One day: rest, or catch up if something slipped.",
        ],
      },
      {
        heading: "When you fall behind",
        text: "Do not move the missed work on top of tomorrow’s. Drop it into the catch-up day. If it happens two weeks in a row, the plan is too big: cut it, and keep the review day.",
      },
    ],
  },
  {
    slug: "mistake-notebook",
    title: "Learn from your mistakes",
    summary:
      "Sort each wrong answer by its cause, then meet it again before you forget it.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Name the cause",
        text: "A wrong answer on its own teaches little. Write one word beside it that says why it happened.",
        points: [
          "Gap: you did not know the fact or method. Learn it, then try a similar question.",
          "Misread: you answered a different question. Underline what is being asked.",
          "Slip: the method was right and the working was not. Write the step you skipped.",
          "Rush: you ran short of time. Practise leaving a hard question and coming back.",
          "Guess: you were unsure, even if you were right. Treat it as a gap.",
        ],
      },
      {
        heading: "Come back on a schedule",
        text: "Try the question again after about 1, 3, 7 and 14 days. Cover your old working and solve it from the start. If you miss it, begin the count again.",
      },
      {
        heading: "Keep it short",
        text: "Note the question, the cause and one line that would have saved you. A notebook that takes too long to fill does not get filled.",
      },
    ],
  },
  {
    slug: "mental-maths",
    title: "Faster arithmetic",
    summary:
      "Ways to cut the working for percentages, products, rates and interest.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Percentages",
        text: "Build a percentage from 10% and 1%. For changes one after another, multiply the factors; do not add the percentages.",
        examples: [
          {
            question: "What is 15% of 640?",
            method: "10% is 64 and 5% is half of that, 32.",
            answer: "96",
          },
          {
            question:
              "A price gets a 20% discount and then 10% off the new price. What is the total discount?",
            method: "0.8 × 0.9 = 0.72, so 72% of the price is left.",
            answer: "28%",
          },
          {
            question:
              "A price rises by 25%. By what percentage must it fall to return to where it began?",
            method:
              "100 becomes 125. The fall needed is 25, measured against 125.",
            answer: "20%",
          },
        ],
      },
      {
        heading: "Products and squares",
        examples: [
          {
            question: "What is 98 × 47?",
            method: "100 × 47 is 4700. Take away 2 × 47, which is 94.",
            answer: "4606",
          },
          {
            question: "What is 45 squared?",
            method:
              "For a number ending in 5, multiply the tens digit by the next number (4 × 5 = 20) and write 25 after it.",
            answer: "2025",
          },
        ],
      },
      {
        heading: "Ratios, speed and work",
        examples: [
          {
            question: "Share Rs 560 in the ratio 3 : 5.",
            method: "There are 8 parts, so one part is Rs 70.",
            answer: "Rs 210 and Rs 350",
          },
          {
            question:
              "You go somewhere at 40 km/h and return by the same road at 60 km/h. What is the average speed?",
            method:
              "Take 120 km each way: 3 hours out and 2 hours back, so 240 km in 5 hours. It is not 50 km/h.",
            answer: "48 km/h",
          },
          {
            question:
              "A finishes a job in 12 days and B in 6 days. How long do they take together?",
            method: "In one day they do 1/12 + 1/6 = 1/4 of the job.",
            answer: "4 days",
          },
        ],
      },
      {
        heading: "Interest",
        examples: [
          {
            question: "Simple interest on Rs 5000 at 8% a year for 3 years?",
            method: "One year is Rs 400, and every year is the same.",
            answer: "Rs 1200",
          },
          {
            question:
              "Rs 5000 grows at 10% a year, compounded yearly. What is it after 2 years?",
            method: "5000 × 1.1 × 1.1.",
            answer: "Rs 6050",
          },
        ],
      },
    ],
  },
  {
    slug: "english-traps",
    title: "Common English traps",
    summary:
      "Agreement, time words and extra words that make a wrong sentence sound right.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Find the real subject",
        points: [
          "“The list of names is on the desk.” The subject is “list”, not “names”.",
          "“Each of the boys has a ticket.” “Each” takes a singular verb.",
          "“Neither the teacher nor the students were ready.” With “neither … nor”, the verb usually agrees with the nearer subject.",
        ],
      },
      {
        heading: "Time words",
        points: [
          "“Since” takes a starting point: “I have lived here since 2019.”",
          "“For” takes a length of time: “I have lived here for five years.”",
          "A finished time takes the simple past: “I saw her yesterday”, not “I have seen her yesterday”.",
        ],
      },
      {
        heading: "Words that are not needed",
        points: [
          "“Discuss the plan”, not “discuss about the plan”.",
          "“Return the book”, not “return back the book”.",
          "“Although it rained, we went”, not “Although it rained, but we went”.",
        ],
      },
      {
        heading: "Pairs to check",
        points: [
          "“Fewer” for things you count, “less” for amounts: fewer chairs, less water.",
          "“Its” means belonging to it; “it’s” means “it is” or “it has”.",
          "“Good at” a skill, “married to” a person, “different from” something else.",
        ],
      },
    ],
  },
  {
    slug: "logical-reasoning",
    title: "Reasoning on paper",
    summary:
      "Draw it before you solve it: series, directions, statements and arrangements.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Number series",
        text: "Write the gaps between the terms. If the gaps are not steady, look at the gaps between the gaps, then at multiplying.",
        examples: [
          {
            question: "What comes next: 3, 6, 11, 18, 27?",
            method: "The gaps are 3, 5, 7 and 9, so the next gap is 11.",
            answer: "38",
          },
        ],
      },
      {
        heading: "Directions",
        text: "Draw north at the top and move one step at a time. Turn the page in your head, not the compass.",
        examples: [
          {
            question:
              "You walk 3 km north and then 4 km east. How far are you from the start in a straight line?",
            method:
              "The two walks make a right angle: the square root of 9 + 16.",
            answer: "5 km",
          },
        ],
      },
      {
        heading: "Statements and conclusions",
        text: "Use only what the statements say, even when it sounds untrue. Draw circles, and accept a conclusion only if every possible drawing supports it.",
        points: [
          "All A are B, and all B are C: so all A are C.",
          "Some A are B, and all B are C: so some A are C.",
          "All A are B, and some B are C: nothing certain follows about A and C.",
        ],
      },
      {
        heading: "Arrangements and family puzzles",
        points: [
          "Place the clue that fixes a position first, not the clue that comes first.",
          "For family puzzles, draw one row for each generation.",
          "Do not assume whether a person is a man or a woman from a name.",
        ],
      },
    ],
  },
  {
    slug: "reading-passages",
    title: "Reading a passage",
    summary:
      "Read for the point first, then let the passage, not your memory, answer.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "First reading",
        points: [
          "Say in a few words what each paragraph does: describes, argues, objects or concludes.",
          "Circle words that turn the meaning, such as “however”, “although” and “unless”.",
          "Do not stop for one unknown word. The next sentence often explains it.",
        ],
      },
      {
        heading: "Answering",
        points: [
          "Go back and find the line that supports your choice before you mark it.",
          "Be careful with “always”, “never”, “only” and “all” when the passage is more cautious.",
          "A choice can be true in real life and still be wrong, because the passage does not say it.",
          "For the main idea, reject choices that cover only one paragraph.",
        ],
      },
    ],
  },
  {
    slug: "general-awareness",
    title: "Building general awareness",
    summary:
      "A small daily habit that beats a long list learned in the last week.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Each day",
        points: [
          "Read the headlines of one reliable news source.",
          "Write down three items: who or what, where, when and why it matters.",
          "Add one older fact about Nepal or the world from a topic you choose for the week.",
        ],
      },
      {
        heading: "Check before you learn",
        text: "Social media posts and copied lists are often old or wrong. Confirm a date, a figure or an office holder with an official or well-established source, and write down when you checked it. Office holders and records change.",
      },
      {
        heading: "Each week",
        text: "Hide the answers in your notes and test yourself. Ask a friend to question you, and explain one item to them without looking.",
      },
    ],
  },
  {
    slug: "reading-tables",
    title: "Reading tables and charts",
    summary:
      "Check the labels and units first, then calculate only what is asked.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Before any sum",
        points: [
          "Read the title, the column headings and the units. A figure in thousands is a thousand times what it looks like.",
          "Check whether the numbers are amounts or percentages, and percentages of what.",
          "If the choices are far apart, round the figures and estimate.",
        ],
      },
      {
        heading: "One small table",
        text: "A shop sold 240 notebooks in January, 300 in February and 270 in March.",
        examples: [
          {
            question:
              "By what percentage did sales rise from January to February?",
            method: "The rise is 60, measured against January’s 240.",
            answer: "25%",
          },
          {
            question:
              "By what percentage did sales fall from February to March?",
            method: "The fall is 30, measured against February’s 300.",
            answer: "10%",
          },
          {
            question: "What were the average monthly sales?",
            method: "The total is 810 over three months.",
            answer: "270",
          },
        ],
      },
    ],
  },
  {
    slug: "word-parts",
    title: "Guess a word from its parts",
    summary: "Prefixes and roots that help with a word you have not met.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Beginnings",
        points: [
          "pre: before (preview). post: after (postpone).",
          "sub: under (submarine). inter: between (international). intra: within (intranet).",
          "bene: good (benefit). mal: bad (malfunction).",
          "anti: against (antibiotic). mis: wrongly (misread).",
        ],
      },
      {
        heading: "Roots",
        points: [
          "chron: time (chronology). bio: life (biography).",
          "graph: write (autograph). dict: say (predict).",
          "spect: look (inspect). port: carry (transport).",
        ],
      },
      {
        heading: "Use it with care",
        text: "Word parts give a likely meaning, not a certain one. “Invaluable” means extremely valuable, not without value. Check the sentence around the word, and add new words to your mistake log with a sentence of your own.",
      },
    ],
  },
  {
    slug: "timed-practice",
    title: "Practising against the clock",
    summary:
      "Build accuracy first, then speed, and learn when to leave a question.",
    reviewedBy: null,
    reviewedOn: null,
    sections: [
      {
        heading: "Accuracy before speed",
        text: "Solve a new kind of question without a clock until you can explain each step. Only then time yourself. Rushing a method you do not know only trains the mistake.",
      },
      {
        heading: "Two passes",
        points: [
          "First pass: answer what you can see how to solve. Mark the rest and move on.",
          "Second pass: return to the marked ones, starting with those closest to done.",
          "Decide in advance how long you will stay stuck before you leave.",
        ],
      },
      {
        heading: "After a timed set",
        text: "Look at where the time went, not only at the score. A question you answered correctly but very slowly belongs in your notes too. Before a real exam, read the rules printed on your own paper and notice; do not rely on what a friend remembers.",
      },
    ],
  },
];

export function isPublished(guide: Guide): boolean {
  const reviewer = guide.reviewedBy?.trim();
  const reviewedOn = guide.reviewedOn;

  if (!reviewer || !reviewedOn || !/^\d{4}-\d{2}-\d{2}$/.test(reviewedOn)) {
    return false;
  }

  const [year, month, day] = reviewedOn.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function findGuide(slug: string): Guide {
  const guide = guides.find((entry) => entry.slug === slug);
  if (!guide) throw new Error(`No guide called ${slug}`);
  return guide;
}
