import { ethers } from "ethers";
import { useState, useRef } from "react";
import { PieChart, Pie, Cell, Tooltip, Legend } from "recharts";

import { analyze } from "./risk.js";

function App() {
  const [transactions, setTransactions] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [account, setAccount] = useState("");
  const [balance, setBalance] = useState("");
  const [network, setNetwork] = useState("");
  const [error, setError] = useState("");
  const request = useRef(0);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [filter, setFilter] = useState("all");
  const [showChart, setShowChart] = useState(false);
  const [page, setPage] = useState("landing");
  const [manualAddress, setManualAddress] = useState("");
  const [loading, setLoading] = useState(false);

  const { score, reasons, flags, transfers, observations, coverage } = analyze(transactions, account);
  const sent = transfers.filter(tx => tx.from.toLowerCase() === account.toLowerCase());
  const sentCount = sent.length;
  const receivedCount = transfers.length - sentCount;
  const transactionCount = transfers.length;
  const values = transfers.map(tx => Number(ethers.formatEther(tx.value)));
  const totalSent = sent.reduce((sum, tx) => sum + Number(ethers.formatEther(tx.value)), 0);
  const totalReceived = transfers.reduce((sum, tx, i) =>
    tx.to.toLowerCase() === account.toLowerCase() ? sum + values[i] : sum, 0);
  const avgTransaction = transactionCount ? (totalSent + totalReceived) / transactionCount : 0;
  const largestTransaction = Math.max(0, ...values);
  const rows = transactions.filter(tx => {
    if (filter === "all") return true;
    if (filter === "flagged") return flags.has(tx.hash);
    return transfers.includes(tx) && (filter === "sent") === sent.includes(tx);
  });
  const pages = Math.max(1, Math.ceil(rows.length / 10));

          const chartData = [ //chart calc
              { name: "Sent", value: totalSent },
              { name: "Received", value: totalReceived }
            ];
          const COLORS = ["#ff4d6d", "#00f0ff"];

  function disconnectWallet() {
    request.current++;
    setAccount("");
    setTransactions([]);
    setManualAddress("");
    setError("");
    setLoading(false);
    setPage("landing");
  }

  async function fetchTransactions(address) {
    const id = ++request.current;
    setLoading(true);
    setError("");
    setAccount("");
    setTransactions([]);
    setBalance("");
    setNetwork("sepolia");
    setPage("dashboard");
    setActiveTab("dashboard");
    setFilter("all");
    setCurrentPage(1);
    try {
      const response = await fetch(`${import.meta.env.VITE_BACKEND_URL || "http://localhost:5000"}/transactions/${address}`);
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.result) ||
          !(data.status === "1" || (data.message === "No transactions found" && !data.result.length))) {
        throw Error();
      }
      if (id !== request.current) return;
      setTransactions(data.result);
      setAccount(address);
      setShowChart(true);
      if (window.ethereum) {
        const provider = new ethers.BrowserProvider(window.ethereum);
        provider.getNetwork().then(async net => {
          if (net.chainId !== 11155111n) return;
          const amount = await provider.getBalance(address);
          if (id === request.current) setBalance(Number(ethers.formatEther(amount)).toFixed(4));
        }).catch(() => { /* Balance is optional. */ });
      }
    } catch {
      if (id === request.current) setError("Sepolia history unavailable. Check the backend and Etherscan API key, then retry.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }

  async function connectWallet() {
    if (!window.ethereum) return alert("No browser wallet detected");
    try {
      const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
      if (address) await fetchTransactions(address);
    } catch {
      alert("Wallet connection failed or cancelled.");
    }
  }

  if (page === "landing") {
          return (
            <div className="landing">
              <h1>AnyWallet</h1>
              <p className="tagline">
                Review recent Ethereum Sepolia activity for unusual patterns
                </p>

              <button
                className="connect-btn"
                onClick={connectWallet}
              >
                Connect Wallet
              </button>

               <button className="connect-btn" onClick={() => setPage("dashboard")}>Look up a public address</button>
               <div className="features">
                <div className="feature">Risk Analysis</div>
                <div className="feature">Transaction History</div>
                <div className="feature">Wallet Intelligence</div>
                </div>

            </div>
          );
        }


  return (
    <div className="app">
      <div className="hero">
        <div className="hero-left">
          <h1 className="title">ANYWALLET</h1>

        <div className="analyze-container">
         <div className="analyze-row">

      <input
        placeholder="Enter wallet address (0x...)"
        className="wallet-input"
        value={manualAddress}
        onChange={(e) => setManualAddress(e.target.value)}
      />

      <button
      className="analyze-btn"
      onClick={() => {
        if (!ethers.isAddress(manualAddress)) {
          alert("Invalid Ethereum wallet address");
          return;
        }
        setActiveTab("dashboard"); //auto opens dashboard
        fetchTransactions(manualAddress);
      }}
      disabled={loading}
    >
      {loading ? "Analyzing..." : "Analyze Wallet"}
    </button>

      </div>
      </div>

      <div className="wallet-btn-area">
        {!account ? (
          <button className="connect-btn" disabled={loading} onClick={connectWallet}>
            Connect Wallet
          </button>
        ) : (
          <button className="connect-btn connected" onClick={disconnectWallet}>
            Close analysis
          </button>
        )}
      </div>


        {account && (
            <div className="tabs">
              <button
                  className={activeTab === "dashboard" ? "tab active" : "tab"}
                  onClick={() => setActiveTab("dashboard")}
                >
                  Dashboard
                </button>

                <button
                className={activeTab === "history" ? "tab active" : "tab"}
                onClick={() => {
                  setActiveTab("history");
                  setCurrentPage(1);
                }}
              >
                Transaction History
              </button>

            </div>
          )}

          {error && <p role="alert">{error}</p>}
          {loading && (
            <div className="loading">
              <div className="spinner"></div>
              Analyzing wallet...
            </div>
          )}

         {account && activeTab === "dashboard" && (
             <div className="dashboard-layout">
            <div className="wallet-panel left-panel">
           <p>
              Address: {account.slice(0,6)}...{account.slice(-5)}
             <button
              className="copy-btn"
              onClick={() => {
                navigator.clipboard.writeText(account);
                alert("Wallet address copied!");
              }}
            >
              Copy
            </button>
            </p>
            {balance && <p>Balance: {balance} ETH</p>}
            <p> Network: {network}
              <span className={`status-dot ${network === "sepolia" ? "online" : "offline"}`}></span>
            </p>
            <h3>Activity review · {score === null ? "No data" : score + " / 100"}</h3>
            <p>Latest {transactions.length} normal Sepolia transactions. Token events and internal transfers are excluded.</p>
            {transactions.length < 10 && <p>Limited history. Some patterns may be missed.</p>}
            {reasons.map(reason => <p className="risk-warning" key={reason}>{reason}</p>)}
            {score === 0 && <p>No scored patterns in this sample.</p>}
            {transactions.length > 0 && (
              <section aria-label="Behavioural analysis">
                <h3>Behavioural analysis</h3>
                <p>Observed from {new Date(coverage.first * 1000).toLocaleDateString()} to {new Date(coverage.last * 1000).toLocaleDateString()}</p>
                <p>{coverage.peers} distinct transfer partners · {coverage.sends} outgoing transfers</p>
                {transactions.length === 100 && <p>100-record limit reached. Earlier activity may be missing.</p>}
                {coverage.sends < 6 && <p>Too few sends for amount comparison.</p>}
                {coverage.last - coverage.first < 8 * 86400 && <p>Frequency comparison needs eight days of history.</p>}
                {observations.length > 0 && <p>These observations add no points.</p>}
                {observations.map(({label, detail, count}) => (
                  <p key={label}><strong>{label} ({count})</strong> · {detail}</p>
                ))}
                {flags.size > 0 && (
                  <button className="chart-toggle" onClick={() => {
                    setFilter("flagged");
                    setCurrentPage(1);
                    setActiveTab("history");
                  }}>Review flagged transactions ({flags.size})</button>
                )}
              </section>
            )}
            <p>Points indicate patterns to review. They do not measure fraud probability or establish safety.</p>
            <p>Totals below count successful, nonzero ETH transfers between different addresses.</p>

               <button
                className="chart-toggle"
                onClick={() => setShowChart(!showChart)}
              >
                {showChart ? "Hide Activity Chart" : "Show Activity Chart"}
              </button>

            <h3 className="analytics-title">Wallet Analytics</h3>
          <div className="analytics-grid">

            <div className="analytics-card">
              <h4>Total Sent</h4>
              <p>{totalSent.toFixed(4)} ETH</p>
            </div>

            <div className="analytics-card">
              <h4>Total Received</h4>
              <p>{totalReceived.toFixed(4)} ETH</p>
            </div>

            <div className="analytics-card">
              <h4>Transfers</h4>
              <p>{transactionCount}</p>
            </div>

            <div className="analytics-card">
              <h4>Avg Transaction</h4>
              <p>{avgTransaction.toFixed(4)} ETH</p>
            </div>

            <div className="analytics-card">
              <h4>Largest Tx</h4>
              <p>{largestTransaction.toFixed(4)} ETH</p>
              </div>

          </div>
          </div>
            {showChart && (
      <div className="chart-panel">
  <h3>Wallet Activity</h3>

<div className="tx-summary">
  Transfers: {transactionCount} |
  Sent: {sentCount} |
  Received: {receivedCount}
</div>

  <PieChart width={300} height={260}>
  <Pie
    data={chartData}
    dataKey="value"
    nameKey="name"
    cx="50%"
    cy="50%"
    innerRadius={60}
    outerRadius={90}
    paddingAngle={3}>
    {chartData.map((entry, index) => (
     <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
    ))}
    </Pie>
    <text
        x="50%"
        y="50%"
        textAnchor="middle"
        dominantBaseline="middle"
        fill="#00f0ff"
        fontSize="16"
        fontWeight="600"
      >
        Activity
    </text>
  <Tooltip />
  <Legend />
</PieChart>

      </div>
    )}
          </div>
        )}



      {account && activeTab === "history" && (
  <div className="history">
    <h2>Transaction History</h2>

    <p>Sepolia · {account}</p>
    <div className="tx-filters" onClick={() => setCurrentPage(1)}>
      <button onClick={() => setFilter("flagged")}>Flagged</button>
      <button onClick={() => setFilter("all")}>All</button>
      <button onClick={() => setFilter("sent")}>Sent</button>
      <button onClick={() => setFilter("received")}>Received</button>
    </div>

    {rows.length === 0 ? (
      <p>No transactions found.</p>
    ) : (
      <table className="tx-table">
        <thead>
          <tr>
            <th>Hash</th>
            <th>Type</th>
            <th>Amount</th>
            <th>Block</th>
            <th>View</th>
            <th>Review</th>
          </tr>
        </thead>

        <tbody>
          {rows.slice((currentPage - 1) * 10, currentPage * 10).map(tx => {
              const amount = ethers.formatEther(tx.value);
              const txRisk = flags.get(tx.hash)?.join(", ");
              const riskColor = txRisk ? "#ffcc00" : "inherit";
              const isSent = tx.from.toLowerCase() === account.toLowerCase();
              return (
                <tr
                    key={tx.hash}
                    style={{
                      background:
                        txRisk ? "rgba(255,77,77,0.1)" : "transparent"
                    }}
                  >
                  <td>{tx.hash.slice(0, 10)}...</td>
                  <td>{tx.isError === "1" ? "Failed" : transfers.includes(tx) ? (isSent ? "Sent" : "Received") : "Other"}</td>
                  <td>{tx.isError === "1" ? "—" : amount + " ETH"}</td>
                  <td>{tx.blockNumber}</td>
                  <td>
                    <a
                      href={`https://sepolia.etherscan.io/tx/${tx.hash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      View
                    </a>
                  </td>
                  <td>
                  <span style={{ color: riskColor, fontWeight: "bold" }}>
                    {txRisk}
                  </span>
                </td>
                </tr>
              );
            })}
        </tbody>
      </table>
    )}
  </div>
)}

{account && activeTab === "history" && (
  <>
    <div className="pagination">
      <button
        className="page-btn"
        disabled={currentPage === 1}
        onClick={() => {
          if (currentPage > 1) {
            const newPage = currentPage - 1;
            setCurrentPage(newPage);

          }
        }}
      >
        ← Previous
      </button>

      <span className="page-number">Page {currentPage} of {pages}</span>

      <button
        className="page-btn"
        disabled={currentPage >= pages}
        onClick={() => {
          const newPage = currentPage + 1;
          setCurrentPage(newPage);

        }}
      >
        Next →
      </button>
    </div>
  </>
)}

      </div>
    </div>
  </div>
);
}

export default App;