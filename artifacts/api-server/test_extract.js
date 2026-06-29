const fetch = require('node-fetch');
async function run() {
  const res = await fetch("http://localhost:5001/notes/extract-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://sciencedirect.com" })
  });
  console.log("Status:", res.status);
  console.log("Body:", await res.text());
}
run();
