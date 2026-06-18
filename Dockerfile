# Use the official, modern GCC Linux image
FROM gcc:latest

# Set the working directory inside the container
WORKDIR /app

# Copy all your C++ files into the container
COPY . .

# Compile the code
RUN g++ -std=c++17 -pthread -O2 main.cpp storage_engine.cpp connection_manager.cpp -o db_node

# Expose port 8001 for our network traffic
EXPOSE 8001

# Run the database node on port 8001 when the container starts
CMD ["./db_node", "8001"]