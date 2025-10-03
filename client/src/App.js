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
  const [aiThinking, setAiThinking] = useState('');
  const [currentPhase, setCurrentPhase] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [showFileModal, setShowFileModal] = useState(false);
  const [designDocument, setDesignDocument] = useState(null);
  const [showDesignModal, setShowDesignModal] = useState(false);
  const [repoUrl, setRepoUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [repoAnalysis, setRepoAnalysis] = useState(null);
  const [showRepoModal, setShowRepoModal] = useState(false);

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
        console.log('🔍 DEBUG: Parsed SSE data:', data);

        if (data.type === 'connected') {
          console.log('Connected to project stream:', activeProject);
          setConnectionStatus('connected');
        } else if (data.type === 'heartbeat') {
          // Handle heartbeat - just keep connection alive
          console.log('SSE heartbeat received');
        } else if (data.type === 'commit') {
          console.log('🔍 DEBUG: Received commit update:', data.commit);
          // Update project with new commit
          setProjects(prev => {
            const newProjects = new Map(prev);
            const project = newProjects.get(activeProject);

            if (project) {
              // Update files
              if (data.commit.files) {
                data.commit.files.forEach(filePath => {
                  const fileData = data.project.files[filePath];
                  if (fileData) {
                    project.files.set(filePath, fileData);
                  }
                });
              }

              // Add commit
              project.commits = [...project.commits, data.commit];

              // Update visualization
              if (data.project.visualization) {
                project.visualization = data.project.visualization;
              }
            }

            return newProjects;
          });
        } else if (data.type === 'ai-thinking') {
          console.log('🔍 DEBUG: AI thinking update:', data.thinking);
          setAiThinking(data.thinking);
          setCurrentPhase(data.phase || 'Thinking...');
        } else if (data.type === 'ai-planning') {
          console.log('🔍 DEBUG: AI planning update:', data.plan);
          setAiThinking(data.plan);
          setCurrentPhase(data.phase || 'Planning Implementation');
        } else if (data.type === 'ai-generating') {
          console.log('🔍 DEBUG: AI generating code:', data.step);
          setAiThinking(data.step);
          setCurrentPhase(data.phase || 'Generating Code');
        } else if (data.type === 'ai-designing') {
          console.log('🔍 DEBUG: AI creating design document:', data.design);
          setAiThinking(data.design);
          setCurrentPhase(data.phase || 'Creating Technical Design');
        } else if (data.type === 'design-document') {
          console.log('🔍 DEBUG: Design document received:', data.designDoc);
          setDesignDocument(data.designDoc);
          setShowDesignModal(true);
        } else if (data.type === 'repo-analysis') {
          console.log('🔍 DEBUG: Repository analysis update:', data.analysis);
          setAiThinking(data.analysis);
          setCurrentPhase(data.phase || 'Analyzing Repository');
        } else if (data.type === 'repo-analysis-complete') {
          console.log('🔍 DEBUG: Repository analysis completed:', data.analysis);
          setRepoAnalysis(data.analysis);
          setShowRepoModal(true);
          setIsAnalyzing(false);
          setAiThinking('');
          setCurrentPhase('');
        } else if (data.type === 'repo-analysis-error') {
          console.error('Repository analysis error:', data.error);
          alert('Repository analysis failed: ' + data.error);
          setIsAnalyzing(false);
          setAiThinking('');
          setCurrentPhase('');
        } else if (data.type === 'completed') {
          console.log('AI building completed');
          setIsBuilding(false);
          setAiThinking('');
          setCurrentPhase('');
        } else if (data.type === 'error') {
          console.error('AI building error:', data.error);
          alert('Error during AI building: ' + data.error);
          setIsBuilding(false);
          setAiThinking('');
          setCurrentPhase('');
        } else {
          console.log('🔍 DEBUG: Unknown SSE message type:', data.type);
        }
      } catch (error) {
        console.error('Error parsing SSE message:', error);
        console.error('Raw event data:', event.data);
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

  // Handle file click to show content
  const handleFileClick = (file) => {
    console.log('🔍 DEBUG: File clicked:', file);
    setSelectedFile(file);
    setShowFileModal(true);
  };

  // Close file modal
  const closeFileModal = () => {
    setShowFileModal(false);
    setSelectedFile(null);
  };

  // Analyze GitHub repository
  const analyzeRepository = async () => {
    if (!repoUrl.trim()) return;

    setIsAnalyzing(true);

    try {
      const response = await fetch('http://localhost:3001/api/analyze-repo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          repoUrl: repoUrl.trim(),
          analysisType: 'overview'
        })
      });

      if (!response.ok) {
        throw new Error('Failed to start repository analysis');
      }

      const { projectId, project } = await response.json();
      setActiveProject(projectId);
      setProjects(prev => new Map(prev).set(projectId, project));

      console.log('Repository analysis started for:', repoUrl);

    } catch (error) {
      console.error('Error starting repository analysis:', error);
      alert('Failed to analyze repository. Please try again.');
      setIsAnalyzing(false);
    }

    setRepoUrl('');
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

        {/* Repository Analysis Input */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Or Analyze Existing Repository</h3>
          <div className="flex gap-4">
            <input
              type="text"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="Enter GitHub repository URL (e.g., https://github.com/facebook/react)"
              className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500"
              disabled={isAnalyzing}
              onKeyPress={(e) => e.key === 'Enter' && analyzeRepository()}
            />
            <button
              onClick={analyzeRepository}
              disabled={isAnalyzing || !repoUrl.trim()}
              className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isAnalyzing ? 'Analyzing...' : 'Analyze Repo'}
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
                <ProjectVisualization project={currentProject} onFileClick={handleFileClick} />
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
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
            <div className="flex items-center justify-center mb-4">
              <div className="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full mr-3"></div>
              <h3 className="text-lg font-semibold text-blue-900">AI is building your project...</h3>
            </div>
            
            {/* AI Thinking Process Display */}
            {(aiThinking || currentPhase) && (
              <div className="bg-white border border-blue-200 rounded-lg p-4 mb-4">
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                  <span className="text-sm font-medium text-blue-700">{currentPhase}</span>
                </div>
                <div className="bg-gray-50 rounded p-3 max-h-48 overflow-y-auto">
                  <pre className="text-sm text-gray-700 whitespace-pre-wrap font-mono">
                    {aiThinking}
                  </pre>
                </div>
              </div>
            )}
            
            <p className="text-blue-700 text-center">
              Watch the commits appear as the AI codes step by step
            </p>
          </div>
        )}

        {/* File Viewer Modal */}
        {showFileModal && selectedFile && (
          <FileViewerModal 
            file={selectedFile} 
            onClose={closeFileModal} 
          />
        )}

        {/* Design Document Modal */}
        {showDesignModal && designDocument && (
          <DesignDocumentModal 
            designDoc={designDocument} 
            onClose={() => setShowDesignModal(false)} 
          />
        )}

        {/* Repository Analysis Modal */}
        {showRepoModal && repoAnalysis && (
          <RepositoryAnalysisModal 
            analysis={repoAnalysis} 
            onClose={() => setShowRepoModal(false)} 
          />
        )}
      </div>
    </div>
  );
}

// Project Visualization Component
function ProjectVisualization({ project, onFileClick }) {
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
              onClick={() => onFileClick(file)}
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
function FileItem({ file, isNew, onClick }) {
  return (
    <div 
      className={`flex items-center p-2 rounded-lg border cursor-pointer hover:shadow-md transition-shadow ${isNew ? 'bg-green-50 border-green-200 hover:bg-green-100' : 'bg-gray-50 border-gray-200 hover:bg-gray-100'}`}
      onClick={onClick}
    >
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

// File Viewer Modal Component
function FileViewerModal({ file, onClose }) {
  const getFileIcon = (path) => {
    if (!path) return '📄';
    if (path.endsWith('.html')) return '🌐';
    if (path.endsWith('.css')) return '🎨';
    if (path.endsWith('.js')) return '⚡';
    if (path.endsWith('.json')) return '📄';
    return '📄';
  };

  const getLanguage = (path) => {
    if (!path) return 'text';
    if (path.endsWith('.html')) return 'html';
    if (path.endsWith('.css')) return 'css';
    if (path.endsWith('.js')) return 'javascript';
    if (path.endsWith('.json')) return 'json';
    return 'text';
  };

  // Handle case where file might be undefined or missing properties
  if (!file) {
    return null;
  }

  const filePath = file.path || 'Unknown file';
  const fileContent = file.content || 'No content available';
  const fileExplanation = file.explanation || 'No explanation available';

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <span className="text-2xl">{getFileIcon(filePath)}</span>
            <h3 className="text-lg font-semibold text-gray-900">{filePath}</h3>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-2xl font-bold"
          >
            ×
          </button>
        </div>

        {/* Modal Content */}
        <div className="flex-1 overflow-hidden">
          <div className="h-full flex flex-col">
            {/* File Info */}
            <div className="p-4 bg-gray-50 border-b border-gray-200">
              <p className="text-sm text-gray-600">{fileExplanation}</p>
            </div>

            {/* Code Content */}
            <div className="flex-1 overflow-auto">
              <pre className="p-4 text-sm font-mono text-gray-800 whitespace-pre-wrap">
                <code className={`language-${getLanguage(filePath)}`}>
                  {fileContent}
                </code>
              </pre>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-gray-200 bg-gray-50">
          <div className="flex justify-between items-center">
            <span className="text-sm text-gray-500">
              {fileContent.length} characters
            </span>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Design Document Modal Component
function DesignDocumentModal({ designDoc, onClose }) {
  if (!designDoc) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
              <span className="text-2xl">📋</span>
            </div>
            <div>
              <h3 className="text-xl font-semibold text-gray-900">{designDoc.title}</h3>
              <p className="text-sm text-gray-600">Technical Design Document</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-2xl font-bold"
          >
            ×
          </button>
        </div>

        {/* Modal Content */}
        <div className="flex-1 overflow-auto p-6">
          <div className="space-y-6">
            {/* Overview */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">📖 Overview</h4>
              <p className="text-gray-700 leading-relaxed">{designDoc.overview}</p>
            </div>

            {/* Architecture */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">🏗️ Architecture</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-blue-50 p-4 rounded-lg">
                  <h5 className="font-medium text-blue-900 mb-2">Frontend</h5>
                  <p className="text-sm text-blue-700">{designDoc.architecture.frontend}</p>
                </div>
                <div className="bg-green-50 p-4 rounded-lg">
                  <h5 className="font-medium text-green-900 mb-2">Backend</h5>
                  <p className="text-sm text-green-700">{designDoc.architecture.backend}</p>
                </div>
                <div className="bg-purple-50 p-4 rounded-lg">
                  <h5 className="font-medium text-purple-900 mb-2">Database</h5>
                  <p className="text-sm text-purple-700">{designDoc.architecture.database}</p>
                </div>
              </div>
            </div>

            {/* Components */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">🧩 Components</h4>
              <div className="space-y-3">
                {designDoc.components.map((component, index) => (
                  <div key={index} className="bg-gray-50 p-4 rounded-lg">
                    <div className="flex items-start justify-between mb-2">
                      <h5 className="font-medium text-gray-900">{component.name}</h5>
                      <div className="flex gap-2">
                        {component.technologies.map((tech, i) => (
                          <span key={i} className="px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded">
                            {tech}
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="text-sm text-gray-600 mb-2">{component.purpose}</p>
                    {component.dependencies.length > 0 && (
                      <p className="text-xs text-gray-500">
                        Dependencies: {component.dependencies.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* User Flow */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">👤 User Flow</h4>
              <div className="space-y-2">
                {designDoc.userFlow.map((step, index) => (
                  <div key={index} className="flex items-start gap-4 p-3 bg-gray-50 rounded-lg">
                    <div className="w-8 h-8 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-sm font-medium">
                      {step.step}
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-gray-900">{step.action}</p>
                      <p className="text-sm text-gray-600">{step.result}</p>
                      <p className="text-xs text-gray-500 mt-1">Component: {step.component}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* File Structure */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">📁 File Structure</h4>
              <div className="space-y-2">
                {designDoc.fileStructure.map((file, index) => (
                  <div key={index} className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg">
                    <span className="text-lg">📄</span>
                    <div className="flex-1">
                      <p className="font-mono text-sm font-medium text-gray-900">{file.path}</p>
                      <p className="text-sm text-gray-600">{file.purpose}</p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {file.keyFeatures.map((feature, i) => (
                          <span key={i} className="px-2 py-1 bg-green-100 text-green-700 text-xs rounded">
                            {feature}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Learning Objectives */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">🎯 Learning Objectives</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {designDoc.learningObjectives.map((objective, index) => (
                  <div key={index} className="flex items-start gap-3 p-3 bg-yellow-50 rounded-lg">
                    <span className="text-lg">✅</span>
                    <p className="text-sm text-gray-700">{objective}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-6 border-t border-gray-200 bg-gray-50">
          <div className="flex justify-between items-center">
            <p className="text-sm text-gray-500">
              This design document outlines the technical approach for building your application
            </p>
            <button
              onClick={onClose}
              className="px-6 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
            >
              Start Building
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Repository Analysis Modal Component
function RepositoryAnalysisModal({ analysis, onClose }) {
  if (!analysis) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-6xl w-full max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
              <span className="text-2xl">🔍</span>
            </div>
            <div>
              <h3 className="text-xl font-semibold text-gray-900">{analysis.title}</h3>
              <p className="text-sm text-gray-600">Repository Analysis</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-2xl font-bold"
          >
            ×
          </button>
        </div>

        {/* Modal Content */}
        <div className="flex-1 overflow-auto p-6">
          <div className="space-y-6">
            {/* Overview */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">📖 Overview</h4>
              <p className="text-gray-700 leading-relaxed">{analysis.overview}</p>
            </div>

            {/* Tech Stack */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">🛠️ Technology Stack</h4>
              <div className="flex flex-wrap gap-2">
                {analysis.techStack?.map((tech, index) => (
                  <span key={index} className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm">
                    {tech}
                  </span>
                ))}
              </div>
            </div>

            {/* Architecture */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">🏗️ Architecture</h4>
              <div className="bg-gray-50 p-4 rounded-lg">
                <h5 className="font-medium text-gray-900 mb-2">{analysis.architecture?.type}</h5>
                <p className="text-sm text-gray-600">{analysis.architecture?.description}</p>
              </div>
            </div>

            {/* Key Components */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">🧩 Key Components</h4>
              <div className="space-y-3">
                {analysis.keyComponents?.map((component, index) => (
                  <div key={index} className="bg-gray-50 p-4 rounded-lg">
                    <div className="flex items-start justify-between mb-2">
                      <h5 className="font-medium text-gray-900">{component.name}</h5>
                      <div className="flex gap-2">
                        {component.files?.map((file, i) => (
                          <span key={i} className="px-2 py-1 bg-green-100 text-green-700 text-xs rounded">
                            {file}
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="text-sm text-gray-600 mb-2">{component.purpose}</p>
                    {component.dependencies?.length > 0 && (
                      <p className="text-xs text-gray-500">
                        Dependencies: {component.dependencies.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* File Structure */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">📁 File Structure</h4>
              <div className="space-y-2">
                {analysis.fileStructure?.map((item, index) => (
                  <div key={index} className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg">
                    <span className="text-lg">📄</span>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="font-mono text-sm font-medium text-gray-900">{item.path}</p>
                        <span className={`px-2 py-1 text-xs rounded ${
                          item.importance === 'high' ? 'bg-red-100 text-red-700' :
                          item.importance === 'medium' ? 'bg-yellow-100 text-yellow-700' :
                          'bg-gray-100 text-gray-700'
                        }`}>
                          {item.importance}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600">{item.purpose}</p>
                      {item.keyFiles?.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {item.keyFiles.map((file, i) => (
                            <span key={i} className="px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded">
                              {file}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Design Patterns */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">🎨 Design Patterns</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {analysis.patterns?.map((pattern, index) => (
                  <div key={index} className="flex items-start gap-3 p-3 bg-purple-50 rounded-lg">
                    <span className="text-lg">🔧</span>
                    <p className="text-sm text-gray-700">{pattern}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Learning Opportunities */}
            <div>
              <h4 className="text-lg font-semibold text-gray-900 mb-3">🎯 Learning Opportunities</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {analysis.learningOpportunities?.map((opportunity, index) => (
                  <div key={index} className="flex items-start gap-3 p-3 bg-yellow-50 rounded-lg">
                    <span className="text-lg">✅</span>
                    <p className="text-sm text-gray-700">{opportunity}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Complexity & Recommendations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h4 className="text-lg font-semibold text-gray-900 mb-3">📊 Complexity Level</h4>
                <div className={`p-3 rounded-lg ${
                  analysis.complexity === 'beginner' ? 'bg-green-50 text-green-700' :
                  analysis.complexity === 'intermediate' ? 'bg-yellow-50 text-yellow-700' :
                  'bg-red-50 text-red-700'
                }`}>
                  <span className="font-medium capitalize">{analysis.complexity}</span>
                </div>
              </div>
              <div>
                <h4 className="text-lg font-semibold text-gray-900 mb-3">💡 Recommendations</h4>
                <div className="space-y-2">
                  {analysis.recommendations?.map((rec, index) => (
                    <div key={index} className="flex items-start gap-2 p-2 bg-blue-50 rounded">
                      <span className="text-sm">💡</span>
                      <p className="text-sm text-gray-700">{rec}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-6 border-t border-gray-200 bg-gray-50">
          <div className="flex justify-between items-center">
            <p className="text-sm text-gray-500">
              This analysis helps you understand the structure and patterns of real-world codebases
            </p>
            <button
              onClick={onClose}
              className="px-6 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition-colors"
            >
              Close Analysis
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}