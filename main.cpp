#include "storage_engine.hpp"
#include "connection_manager.hpp"
#include <iostream>
#include <string>

int main(int argc, char* argv[]) {
    // Default port is 8001 unless specified
    int port = 8001;
    if (argc > 1) {
        port = std::stoi(argv[1]);
    }

    // Name the log file dynamically based on the port
    std::string log_file = "node_" + std::to_string(port) + ".log";
    
    // Initialize the Engine and the Network Server
    StorageEngine engine(log_file);
    ConnectionManager server(engine);
    
    // Start listening for TCP packets
    server.start(port);

    return 0;
}