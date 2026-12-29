/**
 * Generates the virtual 5-year university dataset:
 *  - 5 academic years × 12 virtual students = 60 eligible voters
 *  - 5 academic years × 5 candidates = 25 candidates (top 2 per year = 10 winners)
 *  - 5 per-year Merkle trees (keccak256 sorted pairs)
 *  - 5 per-year 2048-bit RSA keypairs for Chaumian FDH blind signatures
 *
 * Outputs:
 *  - data/election-public.json     (public rosters, candidates, Merkle roots/proofs, RSA public keys)
 *  - data/authority-secrets.json   (RSA private exponents d_1..d_5 — gitignored, server-only)
 */
const fs = require("fs");
const path = require("path");
const {
  buildYearMerkleTree,
  getMerkleProofForStudent,
  generateRSAKeyPair,
} = require("../lib/crypto");

const YEARS_META = {
  1: {
    label: "Year 1 — Freshman",
    shortLabel: "Year 1",
    programFocus: "Foundations & Core CS",
    students: [
      { id: "Y1-001", name: "Alice Martin", email: "alice.martin@uni.edu", major: "Computer Science" },
      { id: "Y1-002", name: "Bilal Hassan", email: "bilal.hassan@uni.edu", major: "Software Eng." },
      { id: "Y1-003", name: "Clara Chen", email: "clara.chen@uni.edu", major: "Cybersecurity" },
      { id: "Y1-004", name: "David Okafor", email: "david.okafor@uni.edu", major: "Computer Science" },
      { id: "Y1-005", name: "Emma Rossi", email: "emma.rossi@uni.edu", major: "Data Science" },
      { id: "Y1-006", name: "Farid Mansour", email: "farid.mansour@uni.edu", major: "Mathematics" },
      { id: "Y1-007", name: "Grace Kim", email: "grace.kim@uni.edu", major: "Software Eng." },
      { id: "Y1-008", name: "Henry Novak", email: "henry.novak@uni.edu", major: "Computer Science" },
      { id: "Y1-009", name: "Ines Haddad", email: "ines.haddad@uni.edu", major: "Cybersecurity" },
      { id: "Y1-010", name: "Jonas Berg", email: "jonas.berg@uni.edu", major: "AI & Robotics" },
      { id: "Y1-011", name: "Keiko Sato", email: "keiko.sato@uni.edu", major: "Data Science" },
      { id: "Y1-012", name: "Lucas Silva", email: "lucas.silva@uni.edu", major: "Computer Science" },
    ],
    candidates: [
      { id: 101, name: "Alice Martin", program: "B.Sc. Computer Science", manifesto: "24/7 freshman lab access, peer tutoring circles, and open study notes." },
      { id: 102, name: "Bilal Hassan", program: "B.Sc. Software Engineering", manifesto: "Weekly coding clinics, starter Git workshops, and hackathon travel grants." },
      { id: 103, name: "Clara Chen", program: "B.Sc. Cybersecurity", manifesto: "Intro CTF club, stronger campus Wi-Fi privacy, and password-manager workshops." },
      { id: 104, name: "David Okafor", program: "B.Sc. Computer Science", manifesto: "Welcome mentorship pairing every Year 1 student with a senior buddy." },
      { id: 105, name: "Emma Rossi", program: "B.Sc. Data Science", manifesto: "Transparent exam prep timelines and shared past-paper repositories." },
    ],
  },
  2: {
    label: "Year 2 — Sophomore",
    shortLabel: "Year 2",
    programFocus: "Algorithms & Systems",
    students: [
      { id: "Y2-001", name: "Maya Patel", email: "maya.patel@uni.edu", major: "Computer Science" },
      { id: "Y2-002", name: "Noah Weber", email: "noah.weber@uni.edu", major: "Cybersecurity" },
      { id: "Y2-003", name: "Olivia Laurent", email: "olivia.laurent@uni.edu", major: "Software Eng." },
      { id: "Y2-004", name: "Paulo Mendes", email: "paulo.mendes@uni.edu", major: "Data Science" },
      { id: "Y2-005", name: "Quinn Brooks", email: "quinn.brooks@uni.edu", major: "Computer Science" },
      { id: "Y2-006", name: "Rania Khoury", email: "rania.khoury@uni.edu", major: "AI & Robotics" },
      { id: "Y2-007", name: "Samuel Boateng", email: "samuel.boateng@uni.edu", major: "Software Eng." },
      { id: "Y2-008", name: "Tessa Lind", email: "tessa.lind@uni.edu", major: "Cybersecurity" },
      { id: "Y2-009", name: "Umar Farooq", email: "umar.farooq@uni.edu", major: "Mathematics" },
      { id: "Y2-010", name: "Vera Kowalski", email: "vera.kowalski@uni.edu", major: "Computer Science" },
      { id: "Y2-011", name: "Will Carter", email: "will.carter@uni.edu", major: "Data Science" },
      { id: "Y2-012", name: "Yasmine Ali", email: "yasmine.ali@uni.edu", major: "Software Eng." },
    ],
    candidates: [
      { id: 201, name: "Maya Patel", program: "B.Sc. Computer Science", manifesto: "Algorithmic study jams and fairer lab grading rubrics." },
      { id: 202, name: "Noah Weber", program: "B.Sc. Cybersecurity", manifesto: "Hands-on Linux & network security bootcamps for sophomores." },
      { id: 203, name: "Olivia Laurent", program: "B.Sc. Software Engineering", manifesto: "Modern Git/CI tooling in team projects and recruiter coffee chats." },
      { id: 204, name: "Paulo Mendes", program: "B.Sc. Data Science", manifesto: "Shared GPU notebook quota for Year 2 applied statistics courses." },
      { id: 205, name: "Rania Khoury", program: "B.Sc. AI & Robotics", manifesto: "Hardware loaner kits and interdisciplinary mini-project showcases." },
    ],
  },
  3: {
    label: "Year 3 — Junior",
    shortLabel: "Year 3",
    programFocus: "Distributed Systems & Security",
    students: [
      { id: "Y3-001", name: "Zane Morales", email: "zane.morales@uni.edu", major: "Cybersecurity" },
      { id: "Y3-002", name: "Amira Benali", email: "amira.benali@uni.edu", major: "Computer Science" },
      { id: "Y3-003", name: "Benny Zhao", email: "benny.zhao@uni.edu", major: "Software Eng." },
      { id: "Y3-004", name: "Chloe Murphy", email: "chloe.murphy@uni.edu", major: "Data Science" },
      { id: "Y3-005", name: "Daniel Ibrahim", email: "daniel.ibrahim@uni.edu", major: "Cybersecurity" },
      { id: "Y3-006", name: "Elena Popov", email: "elena.popov@uni.edu", major: "Mathematics" },
      { id: "Y3-007", name: "Felix Wagner", email: "felix.wagner@uni.edu", major: "Computer Science" },
      { id: "Y3-008", name: "Hannah Lee", email: "hannah.lee@uni.edu", major: "AI & Robotics" },
      { id: "Y3-009", name: "Isaac Mensah", email: "isaac.mensah@uni.edu", major: "Software Eng." },
      { id: "Y3-010", name: "Julia Santos", email: "julia.santos@uni.edu", major: "Cybersecurity" },
      { id: "Y3-011", name: "Karim Nassar", email: "karim.nassar@uni.edu", major: "Computer Science" },
      { id: "Y3-012", name: "Lina Hoang", email: "lina.hoang@uni.edu", major: "Data Science" },
    ],
    candidates: [
      { id: 301, name: "Zane Morales", program: "B.Sc. Cybersecurity", manifesto: "Paid summer internship board and resume/mock-interview marathon." },
      { id: 302, name: "Amira Benali", program: "B.Sc. Computer Science", manifesto: "Research assistant matching portal linking juniors to faculty labs." },
      { id: 303, name: "Benny Zhao", program: "B.Sc. Software Engineering", manifesto: "Open-source credit option and cloud credits for distributed systems." },
      { id: 304, name: "Chloe Murphy", program: "B.Sc. Data Science", manifesto: "More flexible elective scheduling and recorded evening lectures." },
      { id: 305, name: "Elena Popov", program: "B.Sc. Mathematics", manifesto: "Applied cryptography reading group preparing students for Year 4." },
    ],
  },
  4: {
    label: "Year 4 — Senior",
    shortLabel: "Year 4",
    programFocus: "Applied Cryptography & Capstone",
    students: [
      { id: "Y4-001", name: "Marco Conti", email: "marco.conti@uni.edu", major: "Computer Science" },
      { id: "Y4-002", name: "Nadia Petrov", email: "nadia.petrov@uni.edu", major: "Cybersecurity" },
      { id: "Y4-003", name: "Omar Al-Sayed", email: "omar.alsayed@uni.edu", major: "Software Eng." },
      { id: "Y4-004", name: "Priya Nair", email: "priya.nair@uni.edu", major: "AI & Robotics" },
      { id: "Y4-005", name: "Rafael Diaz", email: "rafael.diaz@uni.edu", major: "Computer Science" },
      { id: "Y4-006", name: "Sofia Alvarez", email: "sofia.alvarez@uni.edu", major: "Data Science" },
      { id: "Y4-007", name: "Tariq Darwish", email: "tariq.darwish@uni.edu", major: "Cybersecurity" },
      { id: "Y4-008", name: "Uma Reddy", email: "uma.reddy@uni.edu", major: "Mathematics" },
      { id: "Y4-009", name: "Victor Hugo", email: "victor.hugo@uni.edu", major: "Software Eng." },
      { id: "Y4-010", name: "Wendy Park", email: "wendy.park@uni.edu", major: "Computer Science" },
      { id: "Y4-011", name: "Xander Scott", email: "xander.scott@uni.edu", major: "Cybersecurity" },
      { id: "Y4-012", name: "Yara Haddad", email: "yara.haddad@uni.edu", major: "AI & Robotics" },
    ],
    candidates: [
      { id: 401, name: "Marco Conti", program: "M.Eng. Computer Science", manifesto: "Extended capstone showcase with industry sponsors and alumni judges." },
      { id: 402, name: "Nadia Petrov", program: "M.Eng. Cybersecurity", manifesto: "Security audit grants for student-built capstone prototypes." },
      { id: 403, name: "Omar Al-Sayed", program: "M.Eng. Software Eng.", manifesto: "Dedicated senior quiet rooms and graduation project budget boost." },
      { id: 404, name: "Priya Nair", program: "M.Eng. AI & Robotics", manifesto: "Streamlined thesis formatting templates and faculty office-hour guarantees." },
      { id: 405, name: "Tariq Darwish", program: "M.Eng. Cybersecurity", manifesto: "Cross-year knowledge transfer archive so capstone tools live on." },
    ],
  },
  5: {
    label: "Year 5 — Graduate",
    shortLabel: "Year 5",
    programFocus: "Research & Thesis",
    students: [
      { id: "Y5-001", name: "Aisha Kone", email: "aisha.kone@uni.edu", major: "Cryptography" },
      { id: "Y5-002", name: "Benoit Lefevre", email: "benoit.lefevre@uni.edu", major: "Distributed Sys." },
      { id: "Y5-003", name: "Camila Vega", email: "camila.vega@uni.edu", major: "AI Safety" },
      { id: "Y5-004", name: "Dmitri Volkov", email: "dmitri.volkov@uni.edu", major: "Cryptography" },
      { id: "Y5-005", name: "Esha Verma", email: "esha.verma@uni.edu", major: "Computer Science" },
      { id: "Y5-006", name: "Filip Novak", email: "filip.novak@uni.edu", major: "Cybersecurity" },
      { id: "Y5-007", name: "Gabriela Cruz", email: "gabriela.cruz@uni.edu", major: "Data Science" },
      { id: "Y5-008", name: "Hadi Saleh", email: "hadi.saleh@uni.edu", major: "Distributed Sys." },
      { id: "Y5-009", name: "Iris Tan", email: "iris.tan@uni.edu", major: "AI Safety" },
      { id: "Y5-010", name: "Jakob Holm", email: "jakob.holm@uni.edu", major: "Cryptography" },
      { id: "Y5-011", name: "Klara Weiss", email: "klara.weiss@uni.edu", major: "Cybersecurity" },
      { id: "Y5-012", name: "Liam O'Connor", email: "liam.oconnor@uni.edu", major: "Computer Science" },
    ],
    candidates: [
      { id: 501, name: "Aisha Kone", program: "M.Sc. Cryptography", manifesto: "Conference travel stipends for accepted papers and thesis-writing retreats." },
      { id: 502, name: "Benoit Lefevre", program: "M.Sc. Distributed Systems", manifesto: "Shared Kubernetes testbed cluster for reproducible thesis experiments." },
      { id: 503, name: "Camila Vega", program: "M.Sc. AI Safety", manifesto: "Monthly interdisciplinary ethics & formal verification colloquia." },
      { id: 504, name: "Dmitri Volkov", program: "M.Sc. Cryptography", manifesto: "Faster peer review turnaround for internal thesis milestone drafts." },
      { id: 505, name: "Iris Tan", program: "M.Sc. AI Safety", manifesto: "Improved TA compensation transparency and graduate lounge upgrades." },
    ],
  },
};

function main() {
  const dataDir = path.join(__dirname, "..", "data");
  fs.mkdirSync(dataDir, { recursive: true });

  console.log("Generating 5-year university election dataset...");
  console.log("  - 5 years × 12 virtual students = 60 eligible voters");
  console.log("  - 5 years × 5 candidates = 25 candidates (top 2 per year = 10 winners)");
  console.log("  - 5 independent 2048-bit RSA keypairs for blind signatures\n");

  const publicData = {
    electionTitle: "University Student Council Election 2026-2027",
    generatedAt: new Date().toISOString(),
    numYears: 5,
    winnersPerYear: 2,
    totalWinners: 10,
    rsaModulusBits: 2048,
    years: {},
  };

  const secretData = {
    generatedAt: publicData.generatedAt,
    rsaPrivateKeys: {},
  };

  for (let year = 1; year <= 5; year++) {
    const meta = YEARS_META[year];
    const studentIds = meta.students.map((s) => s.id);
    const { tree, root } = buildYearMerkleTree(year, studentIds);

    const t0 = Date.now();
    const rsa = generateRSAKeyPair(2048);
    const elapsed = Date.now() - t0;

    const studentsWithProofs = meta.students.map((s) => {
      const { leaf, proof } = getMerkleProofForStudent(tree, year, s.id);
      return {
        ...s,
        year,
        leaf,
        merkleProof: proof,
      };
    });

    publicData.years[year] = {
      year,
      label: meta.label,
      shortLabel: meta.shortLabel,
      programFocus: meta.programFocus,
      merkleRoot: root,
      eligibleCount: studentsWithProofs.length,
      rsaPublicKey: {
        modulusBits: rsa.modulusLength,
        modByteLength: rsa.modByteLength,
        modulusHex: rsa.nHex,
        exponentHex: rsa.eHex,
      },
      candidates: meta.candidates.map((c) => ({ ...c, year })),
      students: studentsWithProofs,
    };

    secretData.rsaPrivateKeys[year] = {
      year,
      modByteLength: rsa.modByteLength,
      modulusHex: rsa.nHex,
      exponentHex: rsa.eHex,
      privateExponentHex: rsa.dHex,
    };

    console.log(
      `  Year ${year}: ${studentsWithProofs.length} students | Merkle root ${root.slice(0, 14)}... | RSA-2048 key (${elapsed}ms)`
    );
  }

  const publicPath = path.join(dataDir, "election-public.json");
  const secretPath = path.join(dataDir, "authority-secrets.json");

  fs.writeFileSync(publicPath, JSON.stringify(publicData, null, 2));
  fs.writeFileSync(secretPath, JSON.stringify(secretData, null, 2));

  console.log(`\nSaved public dataset:     ${publicPath}`);
  console.log(`Saved authority secrets:  ${secretPath} (gitignored)`);
}

if (require.main === module) {
  main();
}

module.exports = { main };
