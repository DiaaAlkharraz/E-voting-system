const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const dataPath = path.join(__dirname, "..", "data", "election-public.json");
  if (!fs.existsSync(dataPath)) {
    console.log("data/election-public.json not found — running generator first...");
    require("./generate-data").main();
  }

  const publicData = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();

  console.log(`Deploying UniversityElection to network: ${hre.network.name} (chainId ${network.chainId})`);
  console.log(`Authority (deployer) address: ${deployer.address}`);

  const Factory = await hre.ethers.getContractFactory("UniversityElection");
  const election = await Factory.deploy(publicData.electionTitle);
  await election.waitForDeployment();
  const contractAddress = await election.getAddress();

  console.log(`UniversityElection deployed at: ${contractAddress}\n`);

  for (let year = 1; year <= 5; year++) {
    const yData = publicData.years[year];
    const tx = await election.configureYear(
      year,
      yData.merkleRoot,
      yData.eligibleCount,
      yData.rsaPublicKey.modulusHex,
      yData.rsaPublicKey.exponentHex,
      yData.candidates.map((c) => ({
        id: c.id,
        name: c.name,
        program: c.program,
        manifesto: c.manifesto,
      }))
    );
    await tx.wait();
    console.log(
      `  Configured Year ${year}: ${yData.candidates.length} candidates, ${yData.eligibleCount} eligible voters, Merkle root ${yData.merkleRoot.slice(0, 14)}...`
    );
  }

  const artifact = await hre.artifacts.readArtifact("UniversityElection");
  const deploymentInfo = {
    contractAddress,
    electionTitle: publicData.electionTitle,
    authorityAddress: deployer.address,
    network: hre.network.name,
    chainId: Number(network.chainId),
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  const deploymentPath = path.join(__dirname, "..", "data", "deployment.json");
  fs.writeFileSync(deploymentPath, JSON.stringify(deploymentInfo, null, 2));

  // Sync public deployment & dataset into frontend/public/data if directory exists
  const frontendDataDir = path.join(__dirname, "..", "frontend", "public", "data");
  if (fs.existsSync(path.join(__dirname, "..", "frontend"))) {
    fs.mkdirSync(frontendDataDir, { recursive: true });
    fs.copyFileSync(deploymentPath, path.join(frontendDataDir, "deployment.json"));
    fs.copyFileSync(dataPath, path.join(frontendDataDir, "election-public.json"));
  }

  console.log(`\nSaved deployment info to: ${deploymentPath}`);
  console.log("All 5 academic years configured and locked in Registration phase.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
