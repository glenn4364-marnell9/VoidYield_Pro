import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface YieldData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

interface Notification {
  id: number;
  type: string;
  message: string;
  timestamp: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [yieldData, setYieldData] = useState<YieldData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingData, setCreatingData] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newData, setNewData] = useState({ name: "", value: "", description: "" });
  const [selectedData, setSelectedData] = useState<YieldData | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([
    { id: 1, type: "system", message: "FHE system initialized", timestamp: Date.now() },
    { id: 2, type: "alert", message: "New yield opportunity detected", timestamp: Date.now() - 3600000 },
    { id: 3, type: "info", message: "Encryption protocol active", timestamp: Date.now() - 7200000 }
  ]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [operationHistory, setOperationHistory] = useState<{type: string, message: string, timestamp: number}[]>([]);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevm = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
        addOperation("System", "FHEVM initialized successfully");
      } catch (error) {
        console.error('FHEVM init error:', error);
        showTransactionAlert("error", "FHEVM initialization failed");
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevm();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const contract = await getContractReadOnly();
        if (contract) {
          setContractAddress(await contract.getAddress());
          await fetchYieldData();
        }
      } catch (error) {
        console.error('Load error:', error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [isConnected]);

  const fetchYieldData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setYieldData([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const dataList: YieldData[] = [];
      for (const id of businessIds) {
        try {
          const data = await contract.getBusinessData(id);
          dataList.push({
            id,
            name: data.name,
            encryptedValue: id,
            publicValue1: Number(data.publicValue1) || 0,
            publicValue2: Number(data.publicValue2) || 0,
            description: data.description,
            creator: data.creator,
            timestamp: Number(data.timestamp),
            isVerified: data.isVerified,
            decryptedValue: Number(data.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Data load error:', e);
        }
      }
      setYieldData(dataList);
    } catch (e) {
      console.error('Fetch error:', e);
      showTransactionAlert("error", "Failed to load data");
      setYieldData([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const addOperation = (type: string, message: string) => {
    setOperationHistory(prev => [{
      type,
      message,
      timestamp: Date.now()
    }, ...prev.slice(0, 9)]);
  };

  const showTransactionAlert = (status: "pending" | "success" | "error", message: string) => {
    setTransactionStatus({ visible: true, status, message });
    setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      showTransactionAlert("error", "Connect wallet to create");
      return;
    }
    if (!isInitialized) {
      showTransactionAlert("error", "FHEVM initializing");
      return;
    }
    setShowCreateModal(true);
  };

  const createData = async () => {
    if (!isConnected || !address) { 
      showTransactionAlert("error", "Connect wallet first");
      return; 
    }
    if (!isInitialized) {
      showTransactionAlert("error", "FHEVM not initialized");
      return;
    }
    setCreatingData(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE encryption..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const value = parseInt(newData.value) || 0;
      const businessId = `yield-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, value);
      const tx = await contract.createBusinessData(
        businessId,
        newData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        Math.floor(Math.random() * 1000),
        newData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting confirmation..." });
      await tx.wait();
      showTransactionAlert("success", "Data created successfully!");
      addOperation("Create", `Created encrypted yield data: ${newData.name}`);
      fetchYieldData();
      setShowCreateModal(false);
      setNewData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const msg = e.message?.includes("user rejected") 
        ? "Transaction rejected" 
        : "Creation failed";
      showTransactionAlert("error", msg);
    } finally { 
      setCreatingData(false); 
    }
  };

  const handleDecryptClick = async (id: string) => {
    if (!isConnected) {
      showTransactionAlert("error", "Connect wallet to decrypt");
      return;
    }
    if (!isInitialized) {
      showTransactionAlert("error", "FHEVM not initialized");
      return;
    }
    return await decryptData(id);
  };

  const decryptData = async (id: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      showTransactionAlert("error", "Connect wallet first");
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const data = await contractRead.getBusinessData(id);
      if (data.isVerified) {
        showTransactionAlert("success", "Data already verified");
        return Number(data.decryptedValue) || 0;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(id);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(id, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await fetchYieldData();
      addOperation("Decrypt", `Decrypted yield data: ${clearValue}`);
      showTransactionAlert("success", "Data decrypted and verified!");
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("already verified")) {
        showTransactionAlert("success", "Data already verified");
        await fetchYieldData();
        return null;
      }
      showTransactionAlert("error", "Decryption failed");
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleIsAvailable = async () => {
    if (!isConnected) {
      showTransactionAlert("error", "Connect wallet first");
      return;
    }
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const result = await contract.isAvailable();
      if (result) {
        showTransactionAlert("success", "System is available");
        addOperation("Check", "Checked system availability");
      }
    } catch (e) {
      showTransactionAlert("error", "Availability check failed");
    }
  };

  const calculateStats = () => {
    const total = yieldData.length;
    const verified = yieldData.filter(d => d.isVerified).length;
    const avgValue = total > 0 
      ? yieldData.reduce((sum, d) => sum + d.publicValue1, 0) / total 
      : 0;
    const recent = yieldData.filter(d => 
      Date.now()/1000 - d.timestamp < 60 * 60 * 24
    ).length;
    return { total, verified, avgValue, recent };
  };

  const stats = calculateStats();

  if (loading) return (
    <div className="loading-screen">
      <div className="spinner"></div>
      <p>Loading Ghost Yield Pro...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Ghost Yield Pro</h1>
          <div className="logo-subtitle">FHE Encrypted Yield Management</div>
        </div>
        <div className="header-right">
          <div className="notifications-wrapper">
            <button className="notifications-btn" onClick={() => setShowNotifications(!showNotifications)}>
              🔔
              {notifications.length > 0 && <span className="notification-badge">{notifications.length}</span>}
            </button>
            {showNotifications && (
              <div className="notifications-dropdown">
                <div className="notifications-header">
                  <h3>System Notifications</h3>
                  <button className="close-dropdown" onClick={() => setShowNotifications(false)}>×</button>
                </div>
                <div className="notifications-list">
                  {notifications.map(notification => (
                    <div key={notification.id} className={`notification-item ${notification.type}`}>
                      <div className="notification-message">{notification.message}</div>
                      <div className="notification-time">
                        {new Date(notification.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button className="available-btn" onClick={handleIsAvailable}>Check Availability</button>
          <button className="create-btn" onClick={handleCreateClick}>+ New Yield Data</button>
          <div className="wallet-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="dashboard-grid">
        <div className="stats-panel">
          <h2>Encrypted Yield Analytics</h2>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-icon">📊</div>
              <div className="stat-value">{stats.total}</div>
              <div className="stat-label">Total Entries</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon">🔐</div>
              <div className="stat-value">{stats.verified}</div>
              <div className="stat-label">FHE Verified</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon">⚡</div>
              <div className="stat-value">{stats.avgValue.toFixed(1)}</div>
              <div className="stat-label">Avg Score</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon">🔄</div>
              <div className="stat-value">{stats.recent}</div>
              <div className="stat-label">Last 24h</div>
            </div>
          </div>
        </div>

        <div className="chart-panel">
          <h2>Yield Distribution</h2>
          <div className="chart-container">
            {yieldData.length === 0 ? (
              <div className="no-data">No encrypted yield data available</div>
            ) : (
              <div className="bar-chart">
                {yieldData.slice(0, 6).map((data, index) => (
                  <div key={data.id} className="chart-bar-wrapper">
                    <div className="chart-bar-label">{data.name.substring(0, 10)}</div>
                    <div className="chart-bar-bg">
                      <div 
                        className={`chart-bar ${data.isVerified ? 'verified' : 'encrypted'}`}
                        style={{ height: `${Math.min(100, data.publicValue1 * 10)}%` }}
                      >
                        <span className="bar-value">{data.publicValue1}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="operations-panel">
          <h2>Recent Operations</h2>
          <div className="operations-list">
            {operationHistory.length === 0 ? (
              <div className="no-operations">No operations recorded</div>
            ) : (
              operationHistory.map((op, index) => (
                <div key={index} className="operation-item">
                  <div className="operation-type">{op.type}</div>
                  <div className="operation-message">{op.message}</div>
                  <div className="operation-time">
                    {new Date(op.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="data-panel">
          <div className="panel-header">
            <h2>Encrypted Yield Data</h2>
            <button className="refresh-btn" onClick={fetchYieldData} disabled={isRefreshing}>
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          <div className="data-list">
            {yieldData.length === 0 ? (
              <div className="no-data-message">
                <p>No encrypted yield data found</p>
                <button className="create-action-btn" onClick={handleCreateClick}>
                  Create First Entry
                </button>
              </div>
            ) : (
              yieldData.map((data) => (
                <div 
                  key={data.id} 
                  className={`data-item ${selectedData?.id === data.id ? 'selected' : ''} ${data.isVerified ? 'verified' : ''}`}
                  onClick={() => setSelectedData(data)}
                >
                  <div className="data-item-header">
                    <div className="data-name">{data.name}</div>
                    <div className={`data-status ${data.isVerified ? 'verified' : 'encrypted'}`}>
                      {data.isVerified ? '✅ Verified' : '🔐 Encrypted'}
                    </div>
                  </div>
                  <div className="data-details">
                    <div className="data-detail">
                      <span>Public Score:</span>
                      <span>{data.publicValue1}</span>
                    </div>
                    <div className="data-detail">
                      <span>Timestamp:</span>
                      <span>{new Date(data.timestamp * 1000).toLocaleDateString()}</span>
                    </div>
                    <div className="data-detail">
                      <span>Creator:</span>
                      <span>{data.creator.substring(0, 6)}...{data.creator.substring(38)}</span>
                    </div>
                  </div>
                  {data.isVerified && data.decryptedValue > 0 && (
                    <div className="decrypted-value">
                      Decrypted Value: {data.decryptedValue}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Create Encrypted Yield Data</h2>
              <button className="close-modal" onClick={() => setShowCreateModal(false)}>×</button>
            </div>
            <div className="modal-body">
              <div className="fhe-info">
                <div className="fhe-icon">🔐</div>
                <div className="fhe-text">
                  Data will be encrypted using FHE. Only the value field is FHE-encrypted (integer only).
                </div>
              </div>
              <div className="form-group">
                <label>Name *</label>
                <input 
                  type="text" 
                  value={newData.name} 
                  onChange={(e) => setNewData({...newData, name: e.target.value})}
                  placeholder="Enter yield strategy name"
                />
              </div>
              <div className="form-group">
                <label>Encrypted Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newData.value} 
                  onChange={(e) => setNewData({...newData, value: e.target.value})}
                  placeholder="Enter integer value"
                  min="0"
                  step="1"
                />
                <div className="input-hint">FHE-encrypted integer</div>
              </div>
              <div className="form-group">
                <label>Description</label>
                <input 
                  type="text" 
                  value={newData.description} 
                  onChange={(e) => setNewData({...newData, description: e.target.value})}
                  placeholder="Enter description"
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="cancel-btn" onClick={() => setShowCreateModal(false)}>Cancel</button>
              <button 
                className="submit-btn" 
                onClick={createData}
                disabled={creatingData || isEncrypting || !newData.name || !newData.value}
              >
                {creatingData || isEncrypting ? "Encrypting..." : "Create Encrypted Data"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedData && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Yield Data Details</h2>
              <button className="close-modal" onClick={() => setSelectedData(null)}>×</button>
            </div>
            <div className="modal-body">
              <div className="detail-section">
                <div className="detail-row">
                  <span>Name:</span>
                  <strong>{selectedData.name}</strong>
                </div>
                <div className="detail-row">
                  <span>Description:</span>
                  <span>{selectedData.description}</span>
                </div>
                <div className="detail-row">
                  <span>Public Score:</span>
                  <span>{selectedData.publicValue1}</span>
                </div>
                <div className="detail-row">
                  <span>Public Value 2:</span>
                  <span>{selectedData.publicValue2}</span>
                </div>
                <div className="detail-row">
                  <span>Created:</span>
                  <span>{new Date(selectedData.timestamp * 1000).toLocaleString()}</span>
                </div>
                <div className="detail-row">
                  <span>Creator:</span>
                  <span>{selectedData.creator}</span>
                </div>
                <div className="detail-row">
                  <span>FHE Status:</span>
                  <span className={`status-badge ${selectedData.isVerified ? 'verified' : 'encrypted'}`}>
                    {selectedData.isVerified ? '✅ On-chain Verified' : '🔐 Encrypted'}
                  </span>
                </div>
                {selectedData.isVerified && (
                  <div className="detail-row">
                    <span>Decrypted Value:</span>
                    <strong className="decrypted-value-large">{selectedData.decryptedValue}</strong>
                  </div>
                )}
              </div>
              {!selectedData.isVerified && (
                <div className="decrypt-section">
                  <h3>FHE Decryption</h3>
                  <p>This data is encrypted with FHE. Click below to decrypt and verify on-chain.</p>
                  <button 
                    className="decrypt-btn"
                    onClick={() => handleDecryptClick(selectedData.id)}
                    disabled={isDecrypting || fheIsDecrypting}
                  >
                    {isDecrypting || fheIsDecrypting ? "Decrypting..." : "🔓 Decrypt & Verify"}
                  </button>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="close-btn" onClick={() => setSelectedData(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className={`transaction-alert ${transactionStatus.status}`}>
          <div className="alert-icon">
            {transactionStatus.status === "pending" && "⏳"}
            {transactionStatus.status === "success" && "✅"}
            {transactionStatus.status === "error" && "❌"}
          </div>
          <div className="alert-message">{transactionStatus.message}</div>
        </div>
      )}
    </div>
  );
};

export default App;