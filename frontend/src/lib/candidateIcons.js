/**
 * Candidate visual profiles — accurate boy/girl cartoon avatars with varied
 * hair colors, skin tones, shirt colors, and brief campaign tags.
 */
export const CANDIDATE_PROFILES = {
  // Year 1 — Freshman
  101: { gender: "girl", skin: "#f4cbb2", hair: "#4a2c1d", shirt: "#2e63a6", style: "bob", glasses: true, tag: "Lab Access & Tutoring" },
  102: { gender: "boy", skin: "#d9a679", hair: "#1f1b18", shirt: "#234b7e", style: "short", glasses: false, tag: "Coding & Hackathons" },
  103: { gender: "girl", skin: "#f3cfb6", hair: "#1c1c24", shirt: "#2ab27b", style: "long", glasses: false, tag: "Cybersecurity & CTF" },
  104: { gender: "boy", skin: "#8d5b3c", hair: "#1a1412", shirt: "#3a5f8a", style: "curly", glasses: true, tag: "Senior Mentorship" },
  105: { gender: "girl", skin: "#f5d0b8", hair: "#6b3e26", shirt: "#c98b10", style: "ponytail", glasses: false, tag: "Exam Prep & Notes" },

  // Year 2 — Sophomore
  201: { gender: "girl", skin: "#c98d66", hair: "#1c1614", shirt: "#2e63a6", style: "long", glasses: false, tag: "Algo Study Jams" },
  202: { gender: "boy", skin: "#f2cbb2", hair: "#6e4726", shirt: "#1c3d66", style: "parted", glasses: true, tag: "Linux & NetSec" },
  203: { gender: "girl", skin: "#f5d4be", hair: "#8a5c2c", shirt: "#3f51b5", style: "bob", glasses: false, tag: "Git/CI & Careers" },
  204: { gender: "boy", skin: "#d6a17a", hair: "#2b1d14", shirt: "#2ab27b", style: "short", glasses: false, tag: "Shared GPU Quotas" },
  205: { gender: "girl", skin: "#e6b89a", hair: "#2c1c18", shirt: "#c98b10", style: "ponytail", glasses: true, tag: "Hardware Kits" },

  // Year 3 — Junior
  301: { gender: "boy", skin: "#d9a37e", hair: "#201a17", shirt: "#2e63a6", style: "parted", glasses: false, tag: "Internships & Prep" },
  302: { gender: "girl", skin: "#e5b595", hair: "#241914", shirt: "#2ab27b", style: "long", glasses: true, tag: "Research Labs" },
  303: { gender: "boy", skin: "#f3cfb4", hair: "#1c1b20", shirt: "#234b7e", style: "short", glasses: true, tag: "Open-Source & Cloud" },
  304: { gender: "girl", skin: "#f6d4be", hair: "#7c4724", shirt: "#3a5f8a", style: "bob", glasses: false, tag: "Flexible Electives" },
  305: { gender: "girl", skin: "#f4d1bc", hair: "#5c3b22", shirt: "#3f51b5", style: "ponytail", glasses: false, tag: "Crypto Reading Group" },

  // Year 4 — Senior
  401: { gender: "boy", skin: "#edc3a6", hair: "#3d2518", shirt: "#2e63a6", style: "parted", glasses: false, tag: "Capstone Showcase" },
  402: { gender: "girl", skin: "#f3cfb8", hair: "#4f3222", shirt: "#1c3d66", style: "long", glasses: true, tag: "Audit Grants" },
  403: { gender: "boy", skin: "#d59e76", hair: "#1e1714", shirt: "#2ab27b", style: "short", glasses: false, tag: "Quiet Rooms & Budget" },
  404: { gender: "girl", skin: "#c48860", hair: "#191311", shirt: "#c98b10", style: "bob", glasses: false, tag: "Thesis Support" },
  405: { gender: "boy", skin: "#d9a57e", hair: "#231a15", shirt: "#3a5f8a", style: "curly", glasses: true, tag: "Project Archive" },

  // Year 5 — Graduate
  501: { gender: "girl", skin: "#8a5638", hair: "#191311", shirt: "#2e63a6", style: "long", glasses: false, tag: "Travel Stipends" },
  502: { gender: "boy", skin: "#f2ccb2", hair: "#5a3d28", shirt: "#1c3d66", style: "parted", glasses: true, tag: "K8s Testbed Cluster" },
  503: { gender: "girl", skin: "#e0ae8b", hair: "#2a1a14", shirt: "#2ab27b", style: "ponytail", glasses: false, tag: "AI Ethics Colloquia" },
  504: { gender: "boy", skin: "#f3d1ba", hair: "#3e2e24", shirt: "#3f51b5", style: "short", glasses: false, tag: "Faster Thesis Review" },
  505: { gender: "girl", skin: "#f4cfb5", hair: "#1d1a1f", shirt: "#c98b10", style: "bob", glasses: true, tag: "TA Transparency" },
};

export function getCandidateProfile(candidateId) {
  return (
    CANDIDATE_PROFILES[candidateId] || {
      gender: "boy",
      skin: "#e8be9e",
      hair: "#2d1e15",
      shirt: "#2e63a6",
      style: "short",
      glasses: false,
      tag: "Student Candidate",
    }
  );
}
