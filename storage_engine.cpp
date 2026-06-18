
#include "storage_engine.hpp"

StorageEngine::StorageEngine(const std::string& log_file_path) : log_file_path_(log_file_path) {
    recover_from_log();
    log_file_.open(log_file_path_, std::ios::app);
    if (!log_file_.is_open()) {
        std::cerr << "Failed to open log file: " << log_file_path_ << std::endl;
    }
}

StorageEngine::~StorageEngine() {
    if (log_file_.is_open()) {
        log_file_.close();
    }
}

std::string StorageEngine::get(const std::string& key) {
    std::shared_lock<std::shared_mutex> lock(mutex_); // Shared lock: Multiple readers allowed
    std::cout << "[StorageEngine] 📖 Read-Lock acquired. Fetching Key: '" << key << "'" << std::endl;
    auto it = map_.find(key);
    if (it != map_.end()) {
        std::cout << "[StorageEngine] ✅ Cache Hit! Value found." << std::endl;
        return it->second;
    }
    std::cout << "[StorageEngine] ❌ Cache Miss! Key not found." << std::endl;
    return ""; // Return empty string if not found
}

bool StorageEngine::set(const std::string& key, const std::string& value) {
    std::unique_lock<std::shared_mutex> lock(mutex_); // Exclusive lock: Pause readers to write
    std::cout << "[StorageEngine] 🔒 Write-Lock acquired. Saving Key: '" << key << "'" << std::endl;
    
    // 1. Write-Ahead Log (Durability)
    if (log_file_.is_open()) {
        log_file_ << "SET:" << key << ":" << value << "\n";
        log_file_.flush();
        std::cout << "[StorageEngine] 💾 Appended to WAL (node.log)" << std::endl;
    }
    
    // 2. Update MemTable (In-Memory)
    map_[key] = value;
    std::cout << "[StorageEngine] 🧠 MemTable updated in RAM." << std::endl;
    return true;
}

std::string StorageEngine::get_all_as_string() {
    std::shared_lock<std::shared_mutex> lock(mutex_);
    if (map_.empty()) return "{ } (Empty)";
    
    std::string result = "{\n";
    for (const auto& pair : map_) {
        result += "  \"" + pair.first + "\": \"" + pair.second + "\"\n";
    }
    result += "}";
    return result;
}

void StorageEngine::recover_from_log() {
    std::ifstream infile(log_file_path_);
    if (!infile.is_open()) return;

    std::string line;
    while (std::getline(infile, line)) {
        if (line.substr(0, 4) == "SET:") {
            size_t first_colon = 3;
            size_t second_colon = line.find(':', first_colon + 1);
            if (second_colon != std::string::npos) {
                std::string key = line.substr(first_colon + 1, second_colon - first_colon - 1);
                std::string value = line.substr(second_colon + 1);
                map_[key] = value;
            }
        }
    }
    std::cout << "Crash Recovery: Restored " << map_.size() << " keys from WAL." << std::endl;
}




