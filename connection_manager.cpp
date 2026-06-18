
#include "connection_manager.hpp"
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <netdb.h>
#include <unistd.h>
#include <thread>
#include <iostream>
#include <sstream>
#include <cstring>
#include <cstdlib>

// Initialize the master flag based on the Docker environment variable on boot
ConnectionManager::ConnectionManager(StorageEngine& engine) : engine_(engine) {
    const char* role = std::getenv("NODE_ROLE");
    is_master_ = (role != nullptr && std::string(role) == "master");
}

void ConnectionManager::start(int port) {
    int server_fd = socket(AF_INET, SOCK_STREAM, 0);
    if (server_fd == 0) return;

    int opt = 1;
    setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR | SO_REUSEPORT, &opt, sizeof(opt));

    struct sockaddr_in address;
    address.sin_family = AF_INET;
    address.sin_addr.s_addr = INADDR_ANY;
    address.sin_port = htons(port);

    if (bind(server_fd, (struct sockaddr *)&address, sizeof(address)) < 0) return;
    if (listen(server_fd, 10) < 0) return;

    std::cout << "Node listening on port " << port << "..." << std::endl;

    while (true) {
        int client_socket = accept(server_fd, nullptr, nullptr);
        if (client_socket < 0) continue;
        std::thread client_thread(&ConnectionManager::handle_client, this, client_socket);
        client_thread.detach(); 
    }
}

void ConnectionManager::handle_client(int client_socket) {
    char buffer[1024] = {0};
    while (true) {
        memset(buffer, 0, sizeof(buffer));
        int valread = read(client_socket, buffer, 1024);
        if (valread <= 0) break; // Client disconnected

        std::string request(buffer);
        
        // Strip the newline just for a cleaner log output
        std::string log_req = request;
        if (!log_req.empty() && log_req.back() == '\n') log_req.pop_back();
        std::cout << "\n[Network] 📡 Received TCP Packet: " << log_req << std::endl;

        std::istringstream iss(request);
        std::string command, key, value;
        iss >> command;

        std::string response;
        if (command == "SET") {
            iss >> key;
            std::getline(iss, value);
            if (!value.empty() && value[0] == ' ') value = value.substr(1);
            
            std::cout << "[Network] ⚡ Routing to Storage Engine -> SET" << std::endl;
            engine_.set(key, value);
            response = "OK\n";

            // --- REPLICATION LOGIC ---
            // Use the dynamic boolean instead of the hardcoded environment variable!
            if (is_master_) {
                std::cout << "[Replication] 👑 I am Master. Broadcasting to followers..." << std::endl;
                
                // To keep it simple, we blast it to both followers. 
                std::string followers[] = {"follower1", "follower2"};
                
                for (const std::string& f_host : followers) {
                    int sock = socket(AF_INET, SOCK_STREAM, 0);
                    if (sock >= 0) {
                        struct hostent *server = gethostbyname(f_host.c_str());
                        if (server != nullptr) {
                            struct sockaddr_in serv_addr;
                            memset(&serv_addr, 0, sizeof(serv_addr));
                            serv_addr.sin_family = AF_INET;
                            serv_addr.sin_port = htons(8001); // Inter-container internal port
                            bcopy((char *)server->h_addr, (char *)&serv_addr.sin_addr.s_addr, server->h_length);
                            
                            if (connect(sock, (struct sockaddr *)&serv_addr, sizeof(serv_addr)) >= 0) {
                                std::string fw_cmd = "SET " + key + " " + value + "\n";
                                send(sock, fw_cmd.c_str(), fw_cmd.length(), 0);
                            }
                        }
                        close(sock);
                    }
                }
            }
        } else if (command == "GET") {
            iss >> key;
            std::string res = engine_.get(key);
            if (res == "") {
                response = "NOT_FOUND\n";
            } else {
                response = res + "\n";
            }
        } else if (command == "DUMP") {
            response = engine_.get_all_as_string() + "\n";
        } 
        // NEW: The Sentinel tells us to become the Master!
        else if (command == "PROMOTE") {
            is_master_ = true;
            response = "PROMOTED_TO_MASTER\n";
            std::cout << "Node successfully promoted to Master!" << std::endl;
        } 
        else {
            response = "ERROR: Unknown command\n";
        }

        send(client_socket, response.c_str(), response.length(), 0);
    }
    close(client_socket);
}



