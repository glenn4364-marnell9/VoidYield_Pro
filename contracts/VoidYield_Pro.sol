pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract VoidYield_Pro is ZamaEthereumConfig {
    
    struct YieldStrategy {
        string strategyName;                    
        euint32 encryptedAPY;        
        uint256 publicAPY;          
        uint256 totalValueLocked;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedAPY; 
        bool isVerified; 
    }
    

    mapping(string => YieldStrategy) public yieldStrategies;
    
    string[] public strategyIds;
    
    event StrategyCreated(string indexed strategyId, address indexed creator);
    event DecryptionVerified(string indexed strategyId, uint32 decryptedAPY);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createYieldStrategy(
        string calldata strategyId,
        string calldata strategyName,
        externalEuint32 encryptedAPY,
        bytes calldata inputProof,
        uint256 publicAPY,
        uint256 totalValueLocked,
        string calldata description
    ) external {
        require(bytes(yieldStrategies[strategyId].strategyName).length == 0, "Strategy already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedAPY, inputProof)), "Invalid encrypted input");
        
        yieldStrategies[strategyId] = YieldStrategy({
            strategyName: strategyName,
            encryptedAPY: FHE.fromExternal(encryptedAPY, inputProof),
            publicAPY: publicAPY,
            totalValueLocked: totalValueLocked,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedAPY: 0,
            isVerified: false
        });
        
        FHE.allowThis(yieldStrategies[strategyId].encryptedAPY);
        
        FHE.makePubliclyDecryptable(yieldStrategies[strategyId].encryptedAPY);
        
        strategyIds.push(strategyId);
        
        emit StrategyCreated(strategyId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata strategyId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(yieldStrategies[strategyId].strategyName).length > 0, "Strategy does not exist");
        require(!yieldStrategies[strategyId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(yieldStrategies[strategyId].encryptedAPY);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        yieldStrategies[strategyId].decryptedAPY = decodedValue;
        yieldStrategies[strategyId].isVerified = true;
        
        emit DecryptionVerified(strategyId, decodedValue);
    }
    
    function getEncryptedAPY(string calldata strategyId) external view returns (euint32) {
        require(bytes(yieldStrategies[strategyId].strategyName).length > 0, "Strategy does not exist");
        return yieldStrategies[strategyId].encryptedAPY;
    }
    
    function getYieldStrategy(string calldata strategyId) external view returns (
        string memory strategyName,
        uint256 publicAPY,
        uint256 totalValueLocked,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedAPY
    ) {
        require(bytes(yieldStrategies[strategyId].strategyName).length > 0, "Strategy does not exist");
        YieldStrategy storage data = yieldStrategies[strategyId];
        
        return (
            data.strategyName,
            data.publicAPY,
            data.totalValueLocked,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedAPY
        );
    }
    
    function getAllStrategyIds() external view returns (string[] memory) {
        return strategyIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}