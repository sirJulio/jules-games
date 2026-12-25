// Every word the server deals out: policies, table-talk lines, placards, bot names, company names.

// [text, size and direction, kind]. A "move" changes the share price by that much. A "shake" changes brand sentiment the other way.
// How many of each go in the pile is DECK in engine.js.
export const GOOD = [
  ["Pay the interns. With money.", -1, "move"],
  ["Give everyone a paid day to volunteer", -1, "move"],
  ["Answer the complaints line", -1, "shake"],
  ["Print the ingredients in a size people can read", -1, "shake"],
  ["Let the cleaners use the good lift", -1, "shake"],
  ["Stop calling redundancies \"graduations\"", -1, "shake"],
  ["Donate the leftover catering", -1, "move"],
  ["Let people cancel in one click", -1, "shake"],
  ["Pay small suppliers on time", -1, "move"],
  ["Publish the pay gap, then fix it", -1, "move"],
  ["Swap the car fleet for electric utes", -1, "move"],
  ["Build a childcare centre at head office", -2, "move"],
  ["Clean up the creek we pretended wasn't ours", -2, "shake"],
  ["Cap the boss's pay at 10 times the cleaner's", -2, "move"],
  ["Recall the toaster. Yes, that toaster.", -2, "shake"],
  ["Put the factory roof to work with solar", -2, "shake"],
  ["Pay back the overtime we \"misplaced\"", -2, "move"],
];
export const DODGY = [
  ["Rename the pay cut a \"wellness adjustment\"", 1, "move"],
  ["Hire the chair's nephew as Head of Vibes", 1, "shake"],
  ["Sponsor the inquiry into ourselves", 1, "shake"],
  ["Hold the ethics retreat on a yacht", 1, "shake"],
  ["Charge customers a fee for paying their fees", 1, "move"],
  ["Make the biscuits smaller and the packet bigger", 1, "move"],
  ["Put the apology in the terms and conditions", 1, "shake"],
  ["Move the complaints line to a fax number", 1, "move"],
  ["Win the award we also judge", 1, "shake"],
  ["Replace sick leave with a mindfulness poster", 1, "move"],
  ["Call the leak a \"water feature\"", 1, "shake"],
  ["Offer unlimited leave, subject to approval, never approved", 1, "move"],
  ["Buy the newspaper that keeps ringing", 1, "shake"],
  ["Move head office to a letterbox in the Caymans", 2, "move"],
  ["Sell everyone's data, including Nan's", 2, "shake"],
  ["Rent the staff car park back to the staff", 2, "move"],
  ["Take the grant, skip the project", 2, "shake"],
  ["Bill the government for thinking about it", 2, "move"],
  ["Buy the only competitor and close it", 2, "shake"],
];

// Table talk. "{}" is another board member. mood tells the bots what was meant.
export const LINES = [
  { id: "cant", text: "I reckon {} is a can't.", mood: "accuse" },
  { id: "lying", text: "{} is telling porkies.", mood: "accuse" },
  { id: "circle", text: "Can we circle back to {}?", mood: "nudge" },
  { id: "trust", text: "I have full confidence in {}.", mood: "trust" },
  { id: "money", text: "We needed the money.", mood: "excuse" },
  { id: "open", text: "Happy to be audited.", mood: "calm" },
  { id: "through", text: "Let's just vote it through.", mood: "yes" },
  { id: "down", text: "I'd vote this one down.", mood: "no" },
  { id: "offline", text: "Let's take this offline.", mood: "waffle" },
  { id: "email", text: "As per my last email.", mood: "waffle" },
  { id: "energy", text: "Great energy in the room today.", mood: "waffle" },
  { id: "questions", text: "I'm just asking questions.", mood: "waffle" },
  { id: "paygrade", text: "That's above my pay grade.", mood: "waffle" },
  { id: "yeahnah", text: "Yeah, nah.", mood: "no" },
  { id: "nahyeah", text: "Nah, yeah.", mood: "yes" },
  { id: "noted", text: "Noted, with concern.", mood: "waffle" },
];

// A sacked board member can only hold up a sign. The only nice things to say are ads.
export const PLACARDS = [
  { id: "suck", text: "YOU GUYS SUCK!", nice: false },
  { id: "shame", text: "SHAME!", nice: false },
  { id: "mug", text: "GIVE BACK MY MUG", nice: false },
  { id: "saw", text: "I SAW THAT", nice: false },
  { id: "honk", text: "HONK IF IT'S DODGY", nice: false },
  { id: "shares", text: "BUY SHARES!", nice: true },
  { id: "products", text: "BUY THEIR PRODUCTS!", nice: true },
];

export const BOTS = ["Brenda", "Kev", "Shazza", "Nigel", "Deb", "Trev", "Lorraine", "Gaz", "Sunita", "Bruno"];
export const COMPANIES = ["Warm Hug Industries", "Kindly Pty Ltd", "Fair Go Foods", "Goodfellow & Daughters", "Nice Group", "Sunny Side Holdings"];

export const HEADLINES = {
  rebrand: [
    "X lands fat government contract to count its own money",
    "X now too big to fail, or to return your call",
    "X to run the buses, the hospitals and, for a laugh, the weather",
    "Minister praises X, starts there Monday",
    "X fined $12. Pays in vouchers.",
  ],
  takeover: [
    "Company bought for parts, and the good pens",
    "New owners \"excited\" to close everything",
    "Staff thanked with a tote bag",
  ],
  cans: [
    "Company does the right thing, analysts baffled",
    "Interns paid. Nobody harmed.",
    "Creek has fish in it again",
    "Complaints line answered on second ring",
  ],
};
