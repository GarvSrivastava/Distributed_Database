#ifndef STORAGE_ENGINE_HPP
#define STORAGE_ENGINE_HPP

#include <string>
#include <unordered_map>
#include <shared_mutex>
#include <fstream>
#include <iostream>
#include <mutex>

class StorageEngine {
public:
    StorageEngine(const std::string& log_file_path);
    ~StorageEngine();

    std::string get(const std::string& key);
    bool set(const std::string& key, const std::string& value);

    std::string get_all_as_string(); // NEW: For DUMP command

private:
    void recover_from_log();

    std::unordered_map<std::string, std::string> map_;
    mutable std::shared_mutex mutex_; // The traffic light for threads!
    std::string log_file_path_;
    std::ofstream log_file_;
};

#endif