import React, { useState, useEffect } from 'react';
import { FileText, Folder, GitCommit, ThumbsUp, ThumbsDown, HelpCircle, ChevronRight, ChevronDown, Code2 } from 'lucide-react';

// Main App Component
export default function CodeVisualizerApp() {
  const [projects, setProjects] = useState(new Map());
  const [activeProject, setActiveProject] = useState(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [userInput, setUserInput] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [eventSource, setEventSource] = useState(null);

  // Start new project
  const startNewProject = async () => {
    if (!userInput.trim()) return;

    setIsBuilding(true);

    try {
      // Create project via API
      const response = await fetch('http://localhost:3001/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userPrompt: userInput
        })
      });

      if (!response.ok) {
        throw new Error('Failed to create project');
      }

      const { projectId, project } = await response.json();

      // Convert files object to Map for frontend
      const projectWithMaps = {
        ...project,
        files: new Map(Object.entries(project.files || {}))
      };

      setProjects(prev => new Map(prev).set(projectId, projectWithMaps));
      setActiveProject(projectId);

      // Trigger AI building
      await startAIBuilding(projectId, userInput);

    } catch (error) {
      console.error('Error creating project:', error);
      alert('Failed to create project. Please try again.');
      setIsBuilding(false);
    }

    setUserInput('');
  };

  // Start AI building process
  const startAIBuilding = async (projectId, request) => {
    try {
      const response = await fetch(`http://localhost:3001/api/projects/${projectId}/build`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ request })
      });

      if (!response.ok) {
        throw new Error('Failed to start AI building');
      }

      console.log('AI building started for project:', projectId);

    } catch (error) {
      console.error('Error starting AI build:', error);
      alert('Failed to start AI building. Please try again.');
      setIsBuilding(false);
    }
  };

  // SSE connection management with useEffect
  useEffect(() => {
    if (!activeProject) return;

    console.log('🔍 DEBUG: Setting up SSE connection for project:', activeProject);
    
    const eventSource = new EventSource(`http://localhost:3001/api/projects/${activeProject}/stream`);
    setEventSource(eventSource);

    eventSource.onopen = (event) => {
      console.log('SSE connection opened:', event);
      setConnectionStatus('connected');
    };

    eventSource.onmessage = (event) => {
      console.log('SSE message received:', event.data);
      
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'connected') {
          console.log('Connected to project stream:', activeProject);
          setConnectionStatus('connected');
        } else if (data.type === 'heartbeat') {
          // Handle heartbeat - just keep connection alive
          console.log('SSE heartbeat received');
        } else if (data.type === 'commit') {
          // Update project with new commit
          setProjects(prev => {
            const newProjects = new Map(prev);
            const project = newProjects.get(activeProject);

            if (project) {
              // Update files
              data.commit.files.forEach(filePath => {
                const fileData = data.project.files[filePath];
                if (fileData) {
                  project.files.set(filePath, fileData);
                }
              });

              // Add commit
              project.commits = [...project.commits, data.commit];

              // Update visualization
              project.visualization = data.project.visualization;
            }

            return newProjects;
          });
        } else if (data.type === 'completed') {
          console.log('AI building completed');
          setIsBuilding(false);
        } else if (data.type === 'error') {
          console.error('AI building error:', data.error);
          alert('Error during AI building: ' + data.error);
          setIsBuilding(false);
        }
      } catch (error) {
        console.error('Error parsing SSE message:', error);
      }
    };

    eventSource.onerror = (error) => {
      console.error('SSE error:', error);
      console.log('ReadyState:', eventSource.readyState);
      setConnectionStatus('error');
      
      // Attempt to reconnect after a delay
      setTimeout(() => {
        if (eventSource.readyState === EventSource.CLOSED) {
          console.log('Attempting to reconnect SSE...');
          eventSource.close();
        }
      }, 5000);
    };

    // Cleanup function
    return () => {
      console.log('🔍 DEBUG: Cleaning up SSE connection');
      eventSource.close();
      setEventSource(null);
      setConnectionStatus('disconnected');
    };
  }, [activeProject]);

  // Record user feedback
  const recordFeedback = async (projectId, commitId, feedback) => {
    try {
      const response = await fetch(`http://localhost:3001/api/projects/${projectId}/commits/${commitId}/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ feedback })
      });

      if (!response.ok) {
        throw new Error('Failed to record feedback');
      }

      // Update local state
      setProjects(prev => {
        const newProjects = new Map(prev);
        const project = newProjects.get(projectId);

        if (project) {
          const commit = project.commits.find(c => c.id === commitId);
          if (commit) {
            commit.userFeedback = feedback;
          }
        }

        return newProjects;
      });

    } catch (error) {
      console.error('Error recording feedback:', error);
      // Still update local state for better UX
      setProjects(prev => {
        const newProjects = new Map(prev);
        const project = newProjects.get(projectId);

        if (project) {
          const commit = project.commits.find(c => c.id === commitId);
          if (commit) {
            commit.userFeedback = feedback;
          }
        }

        return newProjects;
      });
    }
  };

  const currentProject = activeProject ? projects.get(activeProject) : null;

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">
                Code Visualizer 🚀
              </h1>
              <p className="text-gray-600">
                Watch AI build your project step-by-step and learn how it works
              </p>
            </div>
            {activeProject && (
              <div className="flex items-center gap-2">
                <div className={`w-3 h-3 rounded-full ${
                  connectionStatus === 'connected' ? 'bg-green-500' :
                  connectionStatus === 'error' ? 'bg-red-500' : 'bg-gray-400'
                }`}></div>
                <span className="text-sm text-gray-600">
                  {connectionStatus === 'connected' ? 'Connected' :
                   connectionStatus === 'error' ? 'Connection Error' : 'Disconnected'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Project Input */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex gap-4">
            <input
              type="text"
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              placeholder="What do you want to build? (e.g., 'Build me a todo app')"
              className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              disabled={isBuilding}
              onKeyPress={(e) => e.key === 'Enter' && startNewProject()}
            />
            <button
              onClick={startNewProject}
              disabled={isBuilding || !userInput.trim()}
              className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isBuilding ? 'Building...' : 'Start Building'}
            </button>
          </div>
        </div>

        {/* Main Content */}
        {currentProject && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Project Visualization */}
            <div className="bg-white rounded-lg shadow-sm">
              <div className="p-4 border-b border-gray-200">
                <h2 className="text-xl font-semibold flex items-center gap-2">
                  <Folder className="w-5 h-5" />
                  Your Project
                </h2>
              </div>
              <div className="p-4">
                <ProjectVisualization project={currentProject} />
              </div>
            </div>

            {/* Commit History */}
            <div className="bg-white rounded-lg shadow-sm">
              <div className="p-4 border-b border-gray-200">
                <h2 className="text-xl font-semibold flex items-center gap-2">
                  <GitCommit className="w-5 h-5" />
                  AI Progress
                </h2>
              </div>
              <div className="p-4 max-h-96 overflow-y-auto">
                <CommitHistory
                  commits={currentProject.commits}
                  onFeedback={(commitId, feedback) => recordFeedback(activeProject, commitId, feedback)}
                />
              </div>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!currentProject && !isBuilding && (
          <div className="text-center py-12">
            <Code2 className="w-16 h-16 text-gray-400 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              Ready to start building?
            </h3>
            <p className="text-gray-600">
              Tell the AI what you want to build and watch it work step-by-step
            </p>
          </div>
        )}

        {/* Building Indicator */}
        {isBuilding && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 text-center">
            <div className="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-4"></div>
            <h3 className="text-lg font-semibold text-blue-900 mb-2">
              AI is building your project...
            </h3>
            <p className="text-blue-700">
              Watch the commits appear as the AI codes step by step
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// Project Visualization Component
function ProjectVisualization({ project }) {
  const files = Array.from(project.files.values());

  return (
    <div className="space-y-4">
      {/* File Tree */}
      <div>
        <h3 className="font-semibold text-gray-700 mb-2">Project Files</h3>
        <div className="space-y-2">
          {files.map((file, index) => (
            <FileItem
              key={file.path || index}
              file={file}
              isNew={project.commits.some(c =>
                c.files.includes(file.path) &&
                c.id === project.commits[project.commits.length - 1]?.id
              )}
            />
          ))}
          {files.length === 0 && (
            <p className="text-gray-500 italic">No files yet...</p>
          )}
        </div>
      </div>

      {/* Connections */}
      {project.visualization.connections.length > 0 && (
        <div>
          <h3 className="font-semibold text-gray-700 mb-2">File Connections</h3>
          <div className="space-y-1 text-sm">
            {project.visualization.connections.map((conn, index) => (
              <div key={index} className="flex items-center text-gray-600">
                <span className="font-mono">{conn.from}</span>
                <ChevronRight className="w-4 h-4 mx-2" />
                <span className="font-mono">{conn.to}</span>
                <span className="ml-2 text-xs bg-gray-100 px-2 py-1 rounded">
                  {conn.reason}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// File Item Component
function FileItem({ file, isNew }) {
  return (
    <div className={`flex items-center p-2 rounded-lg border ${isNew ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
      <FileText className={`w-4 h-4 mr-2 ${isNew ? 'text-green-600' : 'text-gray-600'}`} />
      <div className="flex-1">
        <div className="flex items-center">
          <span className="font-mono text-sm">{file.path}</span>
          {isNew && (
            <span className="ml-2 text-xs bg-green-100 text-green-700 px-2 py-1 rounded-full">
              🆕 New
            </span>
          )}
        </div>
        <p className="text-xs text-gray-600 mt-1">{file.explanation}</p>
      </div>
    </div>
  );
}

// Commit History Component
function CommitHistory({ commits, onFeedback }) {
  return (
    <div className="space-y-4">
      {commits.map((commit, index) => (
        <CommitItem
          key={commit.id}
          commit={commit}
          isLatest={index === commits.length - 1}
          onFeedback={onFeedback}
        />
      ))}
      {commits.length === 0 && (
        <p className="text-gray-500 italic">No commits yet...</p>
      )}
    </div>
  );
}

// Individual Commit Component
function CommitItem({ commit, isLatest, onFeedback }) {
  const [expandedSection, setExpandedSection] = useState(null);

  const toggleSection = (section) => {
    setExpandedSection(expandedSection === section ? null : section);
  };

  return (
    <div className={`border rounded-lg p-4 ${isLatest ? 'border-blue-200 bg-blue-50' : 'border-gray-200'}`}>
      {/* Commit Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1">
          <h4 className="font-semibold text-gray-900">{commit.message}</h4>
          <p className="text-gray-600 text-sm mt-1">{commit.explanation.simple}</p>
          <p className="text-xs text-gray-500 mt-1">{commit.files.length} files changed</p>
        </div>
        {isLatest && (
          <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-full">
            Latest
          </span>
        )}
      </div>

      {/* Expandable Sections */}
      <div className="space-y-2 mb-3">
        {Object.entries(commit.explanation.expandable).map(([key, value]) => (
          <ExpandableSection
            key={key}
            title={`🔍 ${key}`}
            content={value}
            isExpanded={expandedSection === key}
            onToggle={() => toggleSection(key)}
          />
        ))}
      </div>

      {/* User Feedback */}
      <div className="flex items-center gap-2 pt-3 border-t border-gray-200">
        <span className="text-sm text-gray-600">Does this look right?</span>
        <FeedbackButtons
          commitId={commit.id}
          currentFeedback={commit.userFeedback}
          onFeedback={onFeedback}
        />
      </div>
    </div>
  );
}

// Expandable Section Component
function ExpandableSection({ title, content, isExpanded, onToggle }) {
  return (
    <div className="border border-gray-200 rounded">
      <button
        onClick={onToggle}
        className="w-full p-2 text-left text-sm font-medium text-blue-600 hover:bg-blue-50 flex items-center justify-between"
      >
        <span>{title}</span>
        {isExpanded ? (
          <ChevronDown className="w-4 h-4" />
        ) : (
          <ChevronRight className="w-4 h-4" />
        )}
      </button>
      {isExpanded && (
        <div className="p-3 border-t border-gray-200 bg-gray-50">
          <p className="text-sm text-gray-700">{content}</p>
        </div>
      )}
    </div>
  );
}

// Feedback Buttons Component
function FeedbackButtons({ commitId, currentFeedback, onFeedback }) {
  return (
    <div className="flex gap-2">
      <button
        onClick={() => onFeedback(commitId, { type: 'thumbs_up', timestamp: Date.now() })}
        className={`p-1 rounded ${currentFeedback?.type === 'thumbs_up' ? 'bg-green-100 text-green-600' : 'text-gray-400 hover:text-green-600'}`}
      >
        <ThumbsUp className="w-4 h-4" />
      </button>
      <button
        onClick={() => onFeedback(commitId, { type: 'thumbs_down', timestamp: Date.now() })}
        className={`p-1 rounded ${currentFeedback?.type === 'thumbs_down' ? 'bg-red-100 text-red-600' : 'text-gray-400 hover:text-red-600'}`}
      >
        <ThumbsDown className="w-4 h-4" />
      </button>
      <button
        onClick={() => onFeedback(commitId, { type: 'confused', timestamp: Date.now() })}
        className={`p-1 rounded ${currentFeedback?.type === 'confused' ? 'bg-yellow-100 text-yellow-600' : 'text-gray-400 hover:text-yellow-600'}`}
      >
        <HelpCircle className="w-4 h-4" />
      </button>
    </div>
  );
}