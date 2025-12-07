#!/bin/bash

# Setup script for WhatsApp Padel Booking Bot

echo "🎾 WhatsApp Padel Booking Bot - Setup Script"
echo "============================================="
echo ""

# Check Node.js version
echo "Checking Node.js version..."
NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo "❌ Error: Node.js 18 or higher is required"
    echo "   Current version: $(node -v)"
    exit 1
fi
echo "✅ Node.js version: $(node -v)"
echo ""

# Check PostgreSQL
echo "Checking PostgreSQL..."
if command -v psql &> /dev/null; then
    echo "✅ PostgreSQL is installed"
else
    echo "⚠️  PostgreSQL not found. Make sure it's installed and running."
fi
echo ""

# Install dependencies
echo "Installing dependencies..."
npm install
if [ $? -ne 0 ]; then
    echo "❌ Error installing dependencies"
    exit 1
fi
echo "✅ Dependencies installed"
echo ""

# Check .env file
if [ ! -f .env ]; then
    echo "Creating .env file from template..."
    cp .env.example .env
    echo "✅ .env file created"
    echo "⚠️  IMPORTANT: Edit .env file with your credentials before running the bot"
    echo ""
else
    echo "✅ .env file already exists"
    echo ""
fi

# Generate Prisma client
echo "Generating Prisma client..."
npm run prisma:generate
if [ $? -ne 0 ]; then
    echo "❌ Error generating Prisma client"
    exit 1
fi
echo "✅ Prisma client generated"
echo ""

echo "============================================="
echo "✅ Setup completed successfully!"
echo ""
echo "Next steps:"
echo "1. Edit .env file with your credentials"
echo "2. Setup PostgreSQL database"
echo "3. Run: npm run prisma:migrate"
echo "4. Run: npx ts-node src/scripts/seed-db.ts"
echo "5. Start the bot: npm run dev"
echo ""
echo "For production deployment, see README.md"
echo "============================================="
