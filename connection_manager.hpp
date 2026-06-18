
#ifndef CONNECTION_MANAGER_HPP
#define CONNECTION_MANAGER_HPP

#include "storage_engine.hpp"
#include <string>

class ConnectionManager {
public:
    ConnectionManager(StorageEngine& engine);
    void start(int port);

private:
    void handle_client(int client_socket);
    StorageEngine& engine_;
    bool is_master_; // Added this to track master status
};

#endif


