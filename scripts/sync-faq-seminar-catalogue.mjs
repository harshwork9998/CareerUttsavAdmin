import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const path = join(
  process.cwd(),
  "lib/server/whatsapp/faq/knowledge.v3.json"
);
const knowledge = JSON.parse(readFileSync(path, "utf8"));

const titles = [
  "Do What You Love: Passion, Purpose & Profession",
  "Engineering Next: New-Age Branches & Careers",
  "Design & Architecture: Creativity Meets Technology",
  "Management Reimagined: Building Future Leaders",
  "Liberal Arts: Careers, Myths & Facts",
  "Commerce & Finance: Future Careers & FinTech",
  "Study Abroad: Global Pathways & Opportunities",
  "Medicine & Health Sciences: Career Choices – Myths & Facts",
  "Building a Career in Law: Emerging Opportunities",
  "Entrepreneurship & Leadership: Startups & Innovation",
  "Serving the Nation in Uniform: Careers in Defence Services",
  "Engineering in the Age of AI: Future Technologies & Careers",
  "Beyond the Usual: Exploring Offbeat Careers",
  "The Art & Science of Acing Board Exams: Planning, Practice & Performance",
];

const days = [
  "Saturday",
  "Saturday",
  "Saturday",
  "Saturday",
  "Saturday",
  "Saturday",
  "Saturday",
  "Sunday",
  "Sunday",
  "Sunday",
  "Sunday",
  "Sunday",
  "Sunday",
  "Sunday",
];

const dates = days.map((day) =>
  day === "Saturday" ? "19 Dec 2026" : "20 Dec 2026"
);

const times = [
  "9:30 AM – 11:15 AM IST, Auditorium 1",
  "11:30 AM – 12:45 PM IST, Auditorium 1",
  "11:50 AM – 12:50 PM IST, Auditorium 2",
  "1:05 PM – 2:20 PM IST, Auditorium 1",
  "1:10 PM – 2:10 PM IST, Auditorium 2",
  "2:35 PM – 3:50 PM IST, Auditorium 1",
  "2:30 PM – 3:30 PM IST, Auditorium 2",
  "10:15 AM – 11:35 AM IST, Auditorium 1",
  "10:30 AM – 11:30 AM IST, Auditorium 2",
  "11:50 AM – 1:05 PM IST, Auditorium 1",
  "11:50 AM – 12:50 PM IST, Auditorium 2",
  "1:25 PM – 2:40 PM IST, Auditorium 1",
  "1:15 PM – 3:15 PM IST, Auditorium 2",
  "3:15 PM – 4:30 PM IST, Auditorium 1",
];

knowledge.seminars = titles.map((title, index) => ({
  number: index + 1,
  date: dates[index],
  day: days[index],
  title,
  sessionTime: times[index],
  speaker: null,
  notes:
    "Approved 2026 catalogue. Session 11 is Defence (not Funding). Some sessions overlap in time across auditoriums.",
}));

for (const entry of knowledge.entries ?? []) {
  if (
    typeof entry.answer === "string" &&
    entry.answer.includes("How to Fund Your Higher Education on 20 December")
  ) {
    entry.answer =
      "Education loans can help cover eligible study expenses, though terms vary by lender. Funding and finance topics appear in our Commerce & Finance and Study Abroad sessions. The older title “How to Fund Your Higher Education” is historical and is not an active seminar at Career Uttsav 2026.";
  }
}

writeFileSync(path, `${JSON.stringify(knowledge, null, 2)}\n`);
console.log(`Updated ${knowledge.seminars.length} FAQ seminar rows.`);